using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using Restaurant.Application.Features.Customers;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Infrastructure.Identity;

public sealed class CustomerAuthService : ICustomerAuthService
{
    public const string CustomerRole = "Customer";
    private const int MinPasswordLength = 6;

    private readonly RestaurantDbContext _dbContext;
    private readonly IPasswordHasher<Customer> _passwordHasher;
    private readonly string _issuer;
    private readonly string _audience;
    private readonly string _signingKey;
    private readonly int _accessTokenMinutes;
    private readonly int _refreshTokenDays;

    public CustomerAuthService(
        RestaurantDbContext dbContext,
        IPasswordHasher<Customer> passwordHasher,
        IConfiguration configuration)
    {
        _dbContext = dbContext;
        _passwordHasher = passwordHasher;

        // İşçilərlə eyni JWT ayarları; müştəri tokenində tenant_id olmur, rolu "Customer"-dir.
        _issuer = configuration["Jwt:Issuer"]
            ?? throw new InvalidOperationException("JWT issuer is missing.");
        _audience = configuration["Jwt:Audience"]
            ?? throw new InvalidOperationException("JWT audience is missing.");
        _signingKey = configuration["Jwt:Key"]
            ?? throw new InvalidOperationException("JWT signing key is missing.");
        _accessTokenMinutes = int.TryParse(configuration["Jwt:AccessTokenMinutes"], out var minutes) && minutes > 0 ? minutes : 15;
        _refreshTokenDays = int.TryParse(configuration["Jwt:RefreshTokenDays"], out var days) && days > 0 ? days : 14;
    }

    public async Task<CustomerAuthResult> RegisterAsync(CustomerRegisterRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrEmpty(request.Password) || request.Password.Length < MinPasswordLength)
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidInput, $"Şifrə ən azı {MinPasswordLength} simvol olmalıdır.");

        string phone;
        try
        {
            phone = Customer.NormalizePhone(request.PhoneNumber);
        }
        catch (ArgumentException exception)
        {
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidInput, UserMessage(exception));
        }

        // Bu nömrə ilə qonaq qeydi varsa, o hesaba çevrilir (onun sifarişləri də hesaba keçir).
        var customer = await _dbContext.Customers.SingleOrDefaultAsync(x => x.PhoneNumber == phone, cancellationToken);
        if (customer is { IsGuest: false })
            return CustomerAuthResult.Fail(CustomerAuthError.PhoneAlreadyRegistered, "Bu nömrə ilə hesab artıq var. Şifrə ilə daxil ol.");

        try
        {
            if (customer is null)
            {
                customer = Customer.CreateGuest(request.FirstName, request.LastName, phone);
                _dbContext.Customers.Add(customer);
            }
            customer.Register(request.FirstName, request.LastName, _passwordHasher.HashPassword(customer, request.Password));
        }
        catch (ArgumentException exception)
        {
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidInput, UserMessage(exception));
        }

        try
        {
            return CustomerAuthResult.Ok(await IssueTokensAsync(customer, replacing: null, cancellationToken));
        }
        catch (DbUpdateException)
        {
            // Eyni anda eyni nömrə ilə iki qeydiyyat — unikal indeks ikincisini dayandırır.
            return CustomerAuthResult.Fail(CustomerAuthError.PhoneAlreadyRegistered, "Bu nömrə ilə hesab artıq var. Şifrə ilə daxil ol.");
        }
    }

    public async Task<CustomerAuthResult> LoginAsync(CustomerLoginRequest request, CancellationToken cancellationToken = default)
    {
        const string invalidMessage = "Telefon nömrəsi və ya şifrə yanlışdır.";
        if (string.IsNullOrEmpty(request.Password))
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidCredentials, invalidMessage);

        string phone;
        try
        {
            phone = Customer.NormalizePhone(request.PhoneNumber);
        }
        catch (ArgumentException)
        {
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidCredentials, invalidMessage);
        }

        var customer = await _dbContext.Customers.SingleOrDefaultAsync(x => x.PhoneNumber == phone, cancellationToken);
        if (customer is null || customer.IsGuest)
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidCredentials, invalidMessage);

        var now = DateTimeOffset.UtcNow;
        if (customer.IsLockedOut(now))
            return CustomerAuthResult.Fail(CustomerAuthError.LockedOut, "Çox səhv cəhd oldu. Bir neçə dəqiqə sonra yenidən yoxla.");

        var check = _passwordHasher.VerifyHashedPassword(customer, customer.PasswordHash!, request.Password);
        if (check == PasswordVerificationResult.Failed)
        {
            customer.RegisterFailedLogin(now);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidCredentials, invalidMessage);
        }

        customer.RegisterSuccessfulLogin();
        return CustomerAuthResult.Ok(await IssueTokensAsync(customer, replacing: null, cancellationToken));
    }

    public async Task<CustomerAuthResult> GuestAsync(CustomerGuestRequest request, CancellationToken cancellationToken = default)
    {
        string phone;
        try
        {
            phone = Customer.NormalizePhone(request.PhoneNumber);
        }
        catch (ArgumentException exception)
        {
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidInput, UserMessage(exception));
        }

        var customer = await _dbContext.Customers.SingleOrDefaultAsync(x => x.PhoneNumber == phone, cancellationToken);
        // Qeydiyyatlı nömrə ilə qonaq kimi girmək olmaz — yoxsa şifrəsiz başqasının hesabına girmək mümkün olardı.
        if (customer is { IsGuest: false })
            return CustomerAuthResult.Fail(CustomerAuthError.PhoneAlreadyRegistered, "Bu nömrə ilə hesab var. Şifrə ilə daxil ol.");

        try
        {
            if (customer is null)
            {
                customer = Customer.CreateGuest(request.FirstName, request.LastName, phone);
                _dbContext.Customers.Add(customer);
            }
            else
            {
                customer.UpdateGuestName(request.FirstName, request.LastName);
            }
        }
        catch (ArgumentException exception)
        {
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidInput, UserMessage(exception));
        }

        try
        {
            return CustomerAuthResult.Ok(await IssueTokensAsync(customer, replacing: null, cancellationToken));
        }
        catch (DbUpdateException)
        {
            return CustomerAuthResult.Fail(CustomerAuthError.InvalidInput, "Giriş alınmadı, yenidən cəhd et.");
        }
    }

    public async Task<CustomerAuthResponse?> RefreshAsync(string refreshToken, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken)) return null;

        var tokenHash = HashToken(refreshToken);
        var stored = await _dbContext.CustomerRefreshTokens.SingleOrDefaultAsync(x => x.TokenHash == tokenHash, cancellationToken);
        if (stored is null) return null;

        if (stored.RevokedAt.HasValue)
        {
            await RevokeAllAsync(stored.CustomerId, cancellationToken);
            return null;
        }
        if (stored.ExpiresAt <= DateTimeOffset.UtcNow) return null;

        var customer = await _dbContext.Customers.SingleOrDefaultAsync(x => x.Id == stored.CustomerId, cancellationToken);
        if (customer is null) return null;

        return await IssueTokensAsync(customer, stored, cancellationToken);
    }

    public async Task LogoutAsync(string refreshToken, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(refreshToken)) return;

        var tokenHash = HashToken(refreshToken);
        var stored = await _dbContext.CustomerRefreshTokens.SingleOrDefaultAsync(x => x.TokenHash == tokenHash, cancellationToken);
        if (stored is null || stored.RevokedAt.HasValue) return;

        stored.RevokedAt = DateTimeOffset.UtcNow;
        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    private Task RevokeAllAsync(Guid customerId, CancellationToken cancellationToken)
    {
        var now = DateTimeOffset.UtcNow;
        return _dbContext.CustomerRefreshTokens
            .Where(x => x.CustomerId == customerId && x.RevokedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.RevokedAt, now), cancellationToken);
    }

    private async Task<CustomerAuthResponse> IssueTokensAsync(
        Customer customer,
        CustomerRefreshToken? replacing,
        CancellationToken cancellationToken)
    {
        var now = DateTimeOffset.UtcNow;
        var expiresAt = now.AddMinutes(_accessTokenMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, customer.Id.ToString()),
            new(ClaimTypes.Name, $"{customer.FirstName} {customer.LastName}"),
            new(ClaimTypes.Role, CustomerRole),
            new("customer_guest", customer.IsGuest ? "true" : "false"),
        };

        var token = new JwtSecurityToken(
            issuer: _issuer,
            audience: _audience,
            claims: claims,
            notBefore: now.UtcDateTime,
            expires: expiresAt.UtcDateTime,
            signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_signingKey)),
                SecurityAlgorithms.HmacSha256));

        var refreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var storedToken = new CustomerRefreshToken
        {
            Id = Guid.NewGuid(),
            CustomerId = customer.Id,
            TokenHash = HashToken(refreshToken),
            CreatedAt = now,
            ExpiresAt = now.AddDays(_refreshTokenDays),
        };
        _dbContext.CustomerRefreshTokens.Add(storedToken);

        if (replacing is not null)
        {
            replacing.RevokedAt = now;
            replacing.ReplacedByTokenId = storedToken.Id;
        }

        await _dbContext.SaveChangesAsync(cancellationToken);

        return new CustomerAuthResponse(
            new JwtSecurityTokenHandler().WriteToken(token),
            expiresAt,
            refreshToken,
            storedToken.ExpiresAt,
            customer.Id,
            customer.FirstName,
            customer.LastName,
            customer.PhoneNumber,
            customer.IsGuest);
    }

    // ArgumentException mesajın sonuna " (Parameter 'phoneNumber')" əlavə edir — müştəriyə yalnız mətnin özü göstərilir.
    private static string UserMessage(ArgumentException exception) =>
        exception.ParamName is null
            ? exception.Message
            : exception.Message.Replace($" (Parameter '{exception.ParamName}')", string.Empty);

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}