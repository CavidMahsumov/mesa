using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Api.Controllers;

// Ofisiant öz növbəsini açır/bağlayır. Növbədə olmayana müştəri sifarişi və rezerv verilmir.
[ApiController]
[Route("api/shift")]
[Authorize(Roles = "Waiter")]
public sealed class ShiftController(RestaurantDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        if (!TryGetIds(out var tenantId, out var userId)) return Forbid();
        var onShift = await db.Users
            .Where(x => x.Id == userId && x.TenantId == tenantId && x.IsActive)
            .Select(x => (bool?)x.IsOnShift)
            .SingleOrDefaultAsync(cancellationToken);
        return onShift is null ? Forbid() : Ok(new { onShift });
    }

    [HttpPut]
    public async Task<IActionResult> Set(SetShiftRequest request, CancellationToken cancellationToken)
    {
        if (!TryGetIds(out var tenantId, out var userId)) return Forbid();
        var user = await db.Users.SingleOrDefaultAsync(
            x => x.Id == userId && x.TenantId == tenantId && x.IsActive, cancellationToken);
        if (user is null) return Forbid();
        if (!request.OnShift && await HasOpenOrdersAsync(db, tenantId, userId, cancellationToken))
            return Conflict(new { message = "Açıq masan var. Əvvəlcə onu başqa ofisianta ötür və ya hesabı bağlat." });

        user.IsOnShift = request.OnShift;
        await db.SaveChangesAsync(cancellationToken);
        return Ok(new { onShift = user.IsOnShift });
    }

    internal static Task<bool> HasOpenOrdersAsync(
        RestaurantDbContext db, Guid tenantId, Guid waiterId, CancellationToken cancellationToken) =>
        db.RestaurantOrders.AnyAsync(
            x => x.TenantId == tenantId && x.WaiterId == waiterId && x.Status == OrderStatus.Open, cancellationToken);

    private bool TryGetIds(out Guid tenantId, out Guid userId)
    {
        userId = default;
        return Guid.TryParse(User.FindFirstValue("tenant_id"), out tenantId)
            && Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out userId);
    }
}

public sealed record SetShiftRequest(bool OnShift);
