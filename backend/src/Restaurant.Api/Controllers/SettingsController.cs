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

    // Bal sistemi: hesab bağlananda QR ilə sifariş vermiş qeydiyyatlı müştəriyə neçə bal yazılır.
    [HttpGet("points")]
    public async Task<IActionResult> GetPoints(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var settings = await _db.Tenants
            .Where(x => x.Id == tenantId && x.IsActive)
            .Select(x => new { enabled = x.PointsEnabled, pointsPerOrder = x.PointsPerOrder, gameEnabled = x.GameEnabled, gamePoints = x.GamePoints })
            .SingleOrDefaultAsync(ct);
        return settings is null ? NotFound(new { message = "Restaurant was not found." }) : Ok(settings);
    }

    [HttpPut("points")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SetPoints([FromBody] PointsSettingRequest request, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var tenant = await _db.Tenants.SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive, ct);
        if (tenant is null) return NotFound(new { message = "Restaurant was not found." });

        try
        {
            tenant.SetPoints(request.Enabled, request.PointsPerOrder);
            // Göndərilməyibsə, oyun ayarı olduğu kimi qalır.
            tenant.SetGame(request.GameEnabled ?? tenant.GameEnabled, request.GamePoints ?? tenant.GamePoints);
        }
        catch (ArgumentOutOfRangeException exception)
        {
            return BadRequest(new { message = exception.Message.Replace($" (Parameter '{exception.ParamName}')", string.Empty) });
        }

        await _db.SaveChangesAsync(ct);
        return Ok(new { enabled = tenant.PointsEnabled, pointsPerOrder = tenant.PointsPerOrder, gameEnabled = tenant.GameEnabled, gamePoints = tenant.GamePoints });
    }

    [HttpGet("reservations")]
    public async Task<IActionResult> GetReservations(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var setting = await _db.Tenants
            .Where(x => x.Id == tenantId && x.IsActive)
            .Select(x => new ReservationSetting(x.ReservationsEnabled, x.ReservationDeposit, x.ReservationPrepayPercent,
                x.ReservationFreeCancelHours, x.ReservationDurationMinutes, x.ReservationKitchenLeadMinutes))
            .SingleOrDefaultAsync(ct);
        return setting is null ? NotFound(new { message = "Restaurant was not found." }) : Ok(setting);
    }

    [HttpPut("reservations")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SetReservations([FromBody] ReservationSetting request, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var tenant = await _db.Tenants.SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive, ct);
        if (tenant is null) return NotFound(new { message = "Restaurant was not found." });

        try
        {
            tenant.SetReservations(request.Enabled, request.Deposit, request.PrepayPercent,
                request.FreeCancelHours, request.DurationMinutes, request.KitchenLeadMinutes);
        }
        catch (ArgumentOutOfRangeException exception)
        {
            return BadRequest(new { message = exception.Message.Replace($" (Parameter '{exception.ParamName}')", string.Empty) });
        }

        await _db.SaveChangesAsync(ct);
        return Ok(request with { Deposit = tenant.ReservationDeposit });
    }
}

public sealed record ServiceChargeSettingRequest(decimal Percent);

public sealed record PointsSettingRequest(bool Enabled, int PointsPerOrder, bool? GameEnabled = null, int? GamePoints = null);

public sealed record ReservationSetting(
    bool Enabled, decimal Deposit, int PrepayPercent, int FreeCancelHours, int DurationMinutes, int KitchenLeadMinutes);