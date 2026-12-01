using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Api.Controllers;

// Müştərinin balları — hər restoranda ayrıca. Balans hərəkətlərin cəmidir.
[ApiController]
[Route("api/customer/points")]
[Authorize(Policy = "Customer")]
public sealed class CustomerPointsController(RestaurantDbContext db) : ControllerBase
{
    // Müştərinin bal qazandığı bütün restoranlar.
    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId)) return Forbid();

        var totals = await db.CustomerPointTransactions.AsNoTracking()
            .Where(transaction => transaction.CustomerId == customerId)
            .GroupBy(transaction => transaction.TenantId)
            .Select(byTenant => new { TenantId = byTenant.Key, Points = byTenant.Sum(transaction => transaction.Points) })
            .ToListAsync(cancellationToken);
        var tenantIds = totals.Select(total => total.TenantId).ToArray();
        var tenants = await db.Tenants.AsNoTracking()
            .Where(tenant => tenantIds.Contains(tenant.Id) && tenant.IsActive)
            .ToDictionaryAsync(tenant => tenant.Id, cancellationToken);

        return Ok(totals
            .Where(total => tenants.ContainsKey(total.TenantId))
            .Select(total => new
            {
                restaurantId = total.TenantId,
                restaurantName = tenants[total.TenantId].RestaurantName,
                points = total.Points,
                pointsEnabled = tenants[total.TenantId].PointsEnabled,
            })
            .OrderByDescending(balance => balance.points));
    }

    // Bir restoranda: balans və bu restoranın bal qaydası (menyuda göstərmək üçün).
    [HttpGet("{restaurantId:guid}")]
    public async Task<IActionResult> GetForRestaurant(Guid restaurantId, CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId)) return Forbid();

        var tenant = await db.Tenants.AsNoTracking()
            .Where(x => x.Id == restaurantId && x.IsActive)
            .Select(x => new { x.PointsEnabled, x.PointsPerOrder })
            .SingleOrDefaultAsync(cancellationToken);
        if (tenant is null) return NotFound(new { message = "Restoran tapılmadı." });

        var points = await db.CustomerPointTransactions.AsNoTracking()
            .Where(x => x.CustomerId == customerId && x.TenantId == restaurantId)
            .SumAsync(x => x.Points, cancellationToken);

        return Ok(new { points, pointsEnabled = tenant.PointsEnabled, pointsPerOrder = tenant.PointsPerOrder });
    }

    private bool TryGetCustomerId(out Guid customerId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out customerId);
}
