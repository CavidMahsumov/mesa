using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Infrastructure.Persistence;
using System.Security.Claims;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/settings")]
[Authorize]
public sealed class SettingsController : ControllerBase
{
    private readonly RestaurantDbContext _db;
    public SettingsController(RestaurantDbContext db) => _db = db;

    // Ofisiant da oxuyur — düymədə "Servis 10%" göstərmək üçün.
    [HttpGet("service-charge")]
    public async Task<IActionResult> GetServiceCharge(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var percent = await _db.Tenants
            .Where(x => x.Id == tenantId && x.IsActive)
            .Select(x => (decimal?)x.ServiceChargePercent)
            .SingleOrDefaultAsync(ct);
        return percent is null
            ? NotFound(new { message = "Restaurant was not found." })
            : Ok(new { percent });
    }

    [HttpPut("service-charge")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SetServiceCharge([FromBody] ServiceChargeSettingRequest request, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var tenant = await _db.Tenants.SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive, ct);
        if (tenant is null) return NotFound(new { message = "Restaurant was not found." });

        try
        {
            tenant.SetServiceChargePercent(request.Percent);
        }
        catch (ArgumentOutOfRangeException exception)
        {
            return BadRequest(new { message = exception.Message });
        }

        await _db.SaveChangesAsync(ct);
        return Ok(new { percent = tenant.ServiceChargePercent });
    }
}

public sealed record ServiceChargeSettingRequest(decimal Percent);