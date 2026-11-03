namespace Restaurant.Application.Features.Orders.Commands;

// Filtr verilibsə yalnız bu məntəqənin sətirləri qalır. StationId = null → əsas mətbəx.
public sealed record OrderStationFilter(Guid? StationId)
{
    public static readonly OrderStationFilter MainKitchen = new((Guid?)null);
}
