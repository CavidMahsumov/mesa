using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Restaurant.Api.Hubs;
using Restaurant.Application.Features.Orders.Commands;
using Restaurant.Application.Features.Reservations;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/reservations")]
[Authorize]
public sealed class ReservationsController(
    IReservationService reservations,
    IHubContext<OrdersHub> ordersHub,
    RestaurantDbContext db) : ControllerBase
{
    private static readonly TimeSpan MaxRange = TimeSpan.FromDays(62);

    [HttpGet]
    [Authorize(Roles = "Admin,Waiter")]
    public async Task<IActionResult> Get([FromQuery] DateTimeOffset from, [FromQuery] DateTimeOffset to, CancellationToken cancellationToken)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        if (to <= from || to - from > MaxRange) return BadRequest(new { message = "Tarix aralığı düzgün deyil." });
        return Ok(await reservations.GetForTenantAsync(tenantId, from, to, cancellationToken));
    }

    // Mətbəx/bar: hələ növbəyə düşməmiş rezerv yeməkləri (yalnız məlumat).
    [HttpGet("kitchen")]
    [Authorize(Roles = "Admin,Kitchen")]
    public async Task<IActionResult> GetKitchen([FromQuery] string? station, CancellationToken cancellationToken)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();

        OrderStationFilter? filter;
        if (User.IsInRole("Admin"))
        {
            if (string.IsNullOrWhiteSpace(station)) filter = null;
            else if (string.Equals(station, "kitchen", StringComparison.OrdinalIgnoreCase)) filter = OrderStationFilter.MainKitchen;
            else if (Guid.TryParse(station, out var stationId)) filter = new OrderStationFilter(stationId);
            else return BadRequest(new { message = "station parametri 'kitchen' və ya məntəqə ID-si olmalıdır." });
        }
        else
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                    ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId)) return Forbid();
            var user = await db.Users.AsNoTracking()
                .Where(x => x.Id == userId && x.TenantId == tenantId && x.IsActive)
                .Select(x => new { x.StationId })
                .SingleOrDefaultAsync(cancellationToken);
            if (user is null) return Forbid();
            filter = new OrderStationFilter(user.StationId);
        }

        return Ok(await reservations.GetKitchenPreviewAsync(tenantId, filter, cancellationToken));
    }

    [HttpPost("{id:guid}/seat")]
    [Authorize(Roles = "Admin,Waiter")]
    public Task<IActionResult> Seat(Guid id, CancellationToken cancellationToken) =>
        ChangeAsync(tenantId => reservations.SeatAsync(tenantId, id, cancellationToken));

    [HttpPost("{id:guid}/cancel")]
    [Authorize(Roles = "Admin")]
    public Task<IActionResult> Cancel(Guid id, CancellationToken cancellationToken) =>
        ChangeAsync(tenantId => reservations.CancelByRestaurantAsync(tenantId, id, cancellationToken));

    [HttpPost("{id:guid}/no-show")]
    [Authorize(Roles = "Admin")]
    public Task<IActionResult> NoShow(Guid id, CancellationToken cancellationToken) =>
        ChangeAsync(tenantId => reservations.MarkNoShowAsync(tenantId, id, cancellationToken));

    // endsAt = null — vaxtsız. Toqquşma qadağan olunmur, xəbərdarlıq kimi qaytarılır.
    [HttpPut("{id:guid}/end")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> ChangeEnd(Guid id, ChangeReservationEndRequest request, CancellationToken cancellationToken)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        try
        {
            var warnings = await reservations.ChangeEndAsync(tenantId, id, request.EndsAt, cancellationToken);
            if (warnings is null) return NotFound(new { message = "Rezerv tapılmadı." });
            await NotifyAsync(tenantId);
            return Ok(new { warnings });
        }
        catch (InvalidOperationException exception)
        {
            return Conflict(new { message = exception.Message });
        }
    }

    private async Task<IActionResult> ChangeAsync(Func<Guid, Task<bool>> change)
    {
        if (!TryGetTenantId(out var tenantId)) return Forbid();
        try
        {
            if (!await change(tenantId)) return NotFound(new { message = "Rezerv tapılmadı." });
            await NotifyAsync(tenantId);
            return NoContent();
        }
        catch (InvalidOperationException exception)
        {
            return Conflict(new { message = exception.Message });
        }
    }

    private Task NotifyAsync(Guid tenantId) =>
        ordersHub.Clients.Group(OrdersHub.KitchenGroup(tenantId)).SendAsync("OrdersChanged", CancellationToken.None);

    private bool TryGetTenantId(out Guid tenantId) =>
        Guid.TryParse(User.FindFirstValue("tenant_id"), out tenantId);
}

public sealed record ChangeReservationEndRequest(DateTimeOffset? EndsAt);
