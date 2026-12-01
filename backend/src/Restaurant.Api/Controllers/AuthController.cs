using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Restaurant.Application.Features.Auth;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Restaurant.Infrastructure.Features.Stations;
using Restaurant.Infrastructure.Persistence;
namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(IAuthService authService, RestaurantDbContext db) : ControllerBase
{
    [HttpPost("login")]
    [EnableRateLimiting("login")]
    [ProducesResponseType<LoginResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest request)
    {
        var response = await authService.LoginAsync(request);

        if (response is null)
        {
            return Unauthorized(new { message = "Restoran kodu, email və ya şifrə yanlışdır." });
        }

        return Ok(response);
    }
    [HttpPost("refresh")]
    [ProducesResponseType<LoginResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<LoginResponse>> Refresh(RefreshTokenRequest request)
    {
        var response = await authService.RefreshAsync(request.RefreshToken);
        if (response is null)
        {
            return Unauthorized(new { message = "Sessiya bitib, yenidən daxil ol." });
        }

        return Ok(response);
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(RefreshTokenRequest request)
    {
        await authService.LogoutAsync(request.RefreshToken);
        return NoContent();
    }
    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken cancellationToken)
    {
        var userId =
            User.FindFirst(ClaimTypes.NameIdentifier)?.Value
            ?? User.FindFirst("sub")?.Value;

        var tenantId = User.FindFirst("tenant_id")?.Value;

        var roles = User.FindAll(ClaimTypes.Role)
            .Select(claim => claim.Value)
            .ToArray();

        // Məntəqə DB-dən oxunur; null = əsas mətbəx.
        Guid? stationId = null;
        var stationName = StationGuard.MainKitchenName;
        string? stationIcon = StationGuard.MainKitchenIcon;
        if (Guid.TryParse(userId, out var parsedUserId) && Guid.TryParse(tenantId, out var parsedTenantId))
        {
            var station = await (
                from user in db.Users.AsNoTracking()
                join s in db.Stations.AsNoTracking() on user.StationId equals (Guid?)s.Id
                where user.Id == parsedUserId && user.TenantId == parsedTenantId
                select new { s.Id, s.Name, s.Icon })
                .SingleOrDefaultAsync(cancellationToken);
            if (station is not null)
                (stationId, stationName, stationIcon) = (station.Id, station.Name, station.Icon);
        }

        var restaurantName = Guid.TryParse(tenantId, out var ownTenantId)
            ? await db.Tenants.Where(x => x.Id == ownTenantId).Select(x => x.RestaurantName).SingleOrDefaultAsync(cancellationToken)
            : null;

        return Ok(new
        {
            userId,
            tenantId,
            restaurantName,
            fullName = User.Identity?.Name,
            email = User.FindFirst(ClaimTypes.Email)?.Value,
            roles,
            stationId,
            stationName,
            stationIcon
        });
    }
}
