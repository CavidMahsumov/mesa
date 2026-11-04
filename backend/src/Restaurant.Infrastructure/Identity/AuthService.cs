using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using Restaurant.Application.Features.Auth;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Infrastructure.Identity;

public sealed class AuthService : IAuthService
{
    private readonly RestaurantDbContext _dbContext;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly SignInManager<ApplicationUser> _signInManager;
    private readonly string _issuer;
    private readonly string _audience;
    private readonly string _signingKey;
    private readonly int _accessTokenMinutes;
    private readonly int _refreshTokenDays;

    public AuthService(
        RestaurantDbContext dbContext,
        UserManager<ApplicationUser> userManager,
        SignInManager<ApplicationUser> signInManager,
        IConfiguration configuration)
    {
        _dbContext = dbContext;
        _userManager = userManager;
        _signInManager = signInManager;

        _issuer = configuration["Jwt:Issuer"]
            ?? throw new InvalidOperationException("JWT issuer is missing.");
        _audience = configuration["Jwt:Audience"]
            ?? throw new InvalidOperationException("JWT audience is missing.");
        _signingKey = configuration["Jwt:Key"]
            ?? throw new InvalidOperationException("JWT signing key is missing.");

        if (Encoding.UTF8.GetByteCount(_signingKey) < 32)
        {
            throw new InvalidOperationException("JWT signing key must be at least 32 bytes long.");
        }

        _accessTokenMinutes = int.TryParse(configuration["Jwt:AccessTokenMinutes"], out var tokenMinutes)
            ? tokenMinutes
            : 15;
        if (_accessTokenMinutes <= 0)
        {
            throw new InvalidOperationException("JWT access-token duration must be greater than zero.");
        }

        _refreshTokenDays = int.TryParse(configuration["Jwt:RefreshTokenDays"], out var refreshDays)
            ? refreshDays
            : 14;
        if (_refreshTokenDays <= 0)
        {
            throw new InvalidOperationException("Refresh-token duration must be greater than zero.");
        }
    }

    public async Task<LoginResponse?> LoginAsync(LoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.RestaurantCode)
            || string.IsNullOrWhiteSpace(request.Email)
            || string.IsNullOrWhiteSpace(request.Password))
        {
            return null;
        }

        var restaurantCode = request.RestaurantCode.Trim().ToUpperInvariant();
        var normalizedEmail = _userManager.NormalizeEmail(request.Email.Trim());
        if (normalizedEmail is null)
        {
            return null;
        }

        var tenant = await _dbContext.Tenants
            .AsNoTracking()
            .SingleOrDefaultAsync(t => t.RestaurantCode == restaurantCode && t.IsActive);
        if (tenant is null)
        {
            return null;
        }

        var user = await _userManager.Users
            .SingleOrDefaultAsync(u =>
                u.TenantId == tenant.Id
                && u.NormalizedEmail == normalizedEmail
                && u.IsActive);
        if (user is null)
        {
            return null;
        }

        var passwordCheck = await _signInManager.CheckPasswordSignInAsync(
            user,
            request.Password,
            lockoutOnFailure: true);
        if (!passwordCheck.Succeeded)
        {
            return null;
        }

        return await IssueTokensAsync(user, replacing: null);
    }

    public async Task<LoginResponse?> RefreshAsync(string refreshToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            return null;
        }

        var tokenHash = HashToken(refreshToken);
        var stored = await _dbContext.RefreshTokens.SingleOrDefaultAsync(x => x.TokenHash == tokenHash);
        if (stored is null)
        {
            return null;
        }

        if (stored.RevokedAt.HasValue)
        {
            // Artıq istifadə olunmuş token yenidən gəlib — oğurlanmış ola bilər. Bütün sessiyalar bağlanır.
            await RevokeAllForUserAsync(stored.UserId);
            return null;
        }

        if (stored.ExpiresAt <= DateTimeOffset.UtcNow)
        {
            return null;
        }

        // Rol və aktivlik bazadan təzədən oxunur ki, admin dəyişiklikləri yeni access token-ə düşsün.
        var user = await _userManager.Users.SingleOrDefaultAsync(u => u.Id == stored.UserId && u.IsActive);
        if (user is null)
        {
            return null;
        }

        var tenantActive = await _dbContext.Tenants.AnyAsync(t => t.Id == user.TenantId && t.IsActive);
        if (!tenantActive)
        {
            return null;
        }

        return await IssueTokensAsync(user, replacing: stored);
    }

    public async Task LogoutAsync(string refreshToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            return;
        }

        var tokenHash = HashToken(refreshToken);
        var stored = await _dbContext.RefreshTokens.SingleOrDefaultAsync(x => x.TokenHash == tokenHash);
        if (stored is null || stored.RevokedAt.HasValue)
        {
            return;
        }

        stored.RevokedAt = DateTimeOffset.UtcNow;
        await _dbContext.SaveChangesAsync();
    }

    public Task RevokeAllForUserAsync(Guid userId)
    {
        var now = DateTimeOffset.UtcNow;
        return _dbContext.RefreshTokens
            .Where(x => x.UserId == userId && x.RevokedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.RevokedAt, now));
    }

    private async Task<LoginResponse> IssueTokensAsync(ApplicationUser user, RefreshToken? replacing)
    {
        var roles = await _userManager.GetRolesAsync(user);
        var now = DateTimeOffset.UtcNow;
        var expiresAt = now.AddMinutes(_accessTokenMinutes);
        var email = user.Email ?? string.Empty;

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, email),
            new(ClaimTypes.Name, user.FullName),
            new("tenant_id", user.TenantId.ToString())
        };
        claims.AddRange(roles.Select(role => new Claim(ClaimTypes.Role, role)));

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_signingKey)),
            SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _issuer,
            audience: _audience,
            claims: claims,
            notBefore: now.UtcDateTime,
            expires: expiresAt.UtcDateTime,
            signingCredentials: credentials);

        var accessToken = new JwtSecurityTokenHandler().WriteToken(token);

        // Təsadüfi 64 bayt — klientə özü, bazaya hash-i gedir.
        var refreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        var storedToken = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = HashToken(refreshToken),
            CreatedAt = now,
            ExpiresAt = now.AddDays(_refreshTokenDays)
        };
        _dbContext.RefreshTokens.Add(storedToken);

        if (replacing is not null)
        {
            replacing.RevokedAt = now;
            replacing.ReplacedByTokenId = storedToken.Id;
        }

        await _dbContext.SaveChangesAsync();

        return new LoginResponse(
            accessToken,
            expiresAt,
            user.Id,
            user.FullName,
            email,
            roles.ToArray(),
            refreshToken,
            storedToken.ExpiresAt);
    }

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}