using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Restaurant.Application.Features.Restaurants;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/restaurants")]
public sealed class RestaurantsController(IRestaurantAccountService restaurants) : ControllerBase
{
    // Yeni restoran özü qeydiyyatdan keçir; cavabda dərhal admin sessiyası gəlir.
    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("signup")]
    public Task<IActionResult> Register(RegisterRestaurantRequest request, CancellationToken cancellationToken) =>
        RunAsync(async () => StatusCode(StatusCodes.Status201Created, await restaurants.RegisterAsync(request, cancellationToken)));

    [HttpGet("mine")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> GetMine(CancellationToken cancellationToken)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        var profile = await restaurants.GetAsync(tenantId, cancellationToken);
        return profile is null ? NotFound(new { message = "Restoran tapılmadı." }) : Ok(profile);
    }

    [HttpPut("mine")]
    [Authorize(Roles = "Admin")]
    public Task<IActionResult> Rename(RenameRestaurantRequest request, CancellationToken cancellationToken) =>
        RunAsync(async () =>
        {
            if (!TryGetTenantId(out var tenantId)) return Forbid();
            var profile = await restaurants.RenameAsync(tenantId, request.Name, cancellationToken);
            return profile is null ? NotFound(new { message = "Restoran tapılmadı." }) : Ok(profile);
        });

    [HttpPost("mine/close")]
    [Authorize(Roles = "Admin")]
    [EnableRateLimiting("login")]
    public Task<IActionResult> Close(CloseRestaurantRequest request, CancellationToken cancellationToken) =>
        RunAsync(async () =>
        {
            if (!TryGetTenantId(out var tenantId)
                || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var adminId)) return Forbid();
            await restaurants.CloseAsync(tenantId, adminId, request.Password, cancellationToken);
            return NoContent();
        });

    private async Task<IActionResult> RunAsync(Func<Task<IActionResult>> action)
    {
        try
        {
            return await action();
        }
        catch (ArgumentException exception)
        {
            return BadRequest(new { message = exception.Message });
        }
        catch (InvalidOperationException exception)
        {
            return Conflict(new { message = exception.Message });
        }
    }

    private bool TryGetTenantId(out Guid tenantId) =>
        Guid.TryParse(User.FindFirstValue("tenant_id"), out tenantId);
}

public sealed record RenameRestaurantRequest(string? Name);

public sealed record CloseRestaurantRequest(string? Password);
