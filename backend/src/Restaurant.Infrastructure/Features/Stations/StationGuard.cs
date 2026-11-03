using Microsoft.EntityFrameworkCore;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Infrastructure.Features.Stations;

public static class StationGuard
{
    public const string MainKitchenName = "Mətbəx";
    public const string MainKitchenIcon = "🍳";

    // null = əsas mətbəx, yoxlamaya ehtiyac yoxdur. Başqa restoranın və ya passiv məntəqə → 400.
    public static async Task EnsureActiveStationAsync(
        this RestaurantDbContext dbContext,
        Guid tenantId,
        Guid? stationId,
        CancellationToken cancellationToken = default)
    {
        if (stationId is null)
            return;

        var exists = await dbContext.Stations.AnyAsync(
            station => station.Id == stationId.Value
                && station.TenantId == tenantId
                && station.IsActive,
            cancellationToken);

        if (!exists)
            throw new ArgumentException("Məntəqə tapılmadı və ya passivdir.", nameof(stationId));
    }
}
