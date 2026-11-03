using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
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

        var configuredTokenMinutes = configuration["Jwt:AccessTokenMinutes"];
        _accessTokenMinutes = int.TryParse(configuredTokenMinutes, out var tokenMinutes)
            ? tokenMinutes
            : 30;
        if (_accessTokenMinutes <= 0)
        {
            throw new InvalidOperationException("JWT access-token duration must be greater than zero.");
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

        var roles = await _userManager.GetRolesAsync(user);
        var expiresAt = DateTimeOffset.UtcNow.AddMinutes(_accessTokenMinutes);
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email ?? request.Email.Trim()),
            new(ClaimTypes.Name, user.FullName),
            new("tenant_id", tenant.Id.ToString())
        };
        claims.AddRange(roles.Select(role => new Claim(ClaimTypes.Role, role)));

        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_signingKey)),
            SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _issuer,
            audience: _audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: expiresAt.UtcDateTime,
            signingCredentials: credentials);

        var accessToken = new JwtSecurityTokenHandler().WriteToken(token);

        return new LoginResponse(
            accessToken,
            expiresAt,
            user.Id,
            user.FullName,
            user.Email ?? request.Email.Trim(),
            roles.ToArray());
    }
}
