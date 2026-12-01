using Restaurant.Application.Features.Orders.Commands;

namespace Restaurant.Application.Features.Reservations;

public interface IReservationService
{
    Task<IReadOnlyList<ReservableRestaurantDto>> GetRestaurantsAsync(CancellationToken cancellationToken = default);

    Task<TableAvailabilityDto> GetAvailableTablesAsync(
        Guid tenantId, DateTimeOffset startsAt, int partySize, CancellationToken cancellationToken = default);

    Task<ReservationDto> CreateAsync(Guid customerId, CreateReservationRequest request, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ReservationDto>> GetForCustomerAsync(Guid customerId, CancellationToken cancellationToken = default);

    // Vaxtında ləğvdə pul qaytarılır, gec ləğvdə restoranda qalır. Rezerv tapılmasa null.
    Task<ReservationDto?> CancelByCustomerAsync(Guid customerId, Guid reservationId, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<ReservationDto>> GetForTenantAsync(
        Guid tenantId, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);

    Task<bool> SeatAsync(Guid tenantId, Guid reservationId, CancellationToken cancellationToken = default);

    // Restoran ləğv edəndə pul həmişə qaytarılır.
    Task<bool> CancelByRestaurantAsync(Guid tenantId, Guid reservationId, CancellationToken cancellationToken = default);

    Task<bool> MarkNoShowAsync(Guid tenantId, Guid reservationId, CancellationToken cancellationToken = default);

    // endsAt = null — vaxtsız. Toqquşan rezervlərin xəbərdarlığını qaytarır (dəyişiklik yenə edilir); rezerv tapılmasa null.
    Task<IReadOnlyList<string>?> ChangeEndAsync(
        Guid tenantId, Guid reservationId, DateTimeOffset? endsAt, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<KitchenReservationDto>> GetKitchenPreviewAsync(
        Guid tenantId, OrderStationFilter? stationFilter, CancellationToken cancellationToken = default);

    // Arxa plan: vaxtı çatan yeməkləri mətbəxə göndərir.
    Task<IReadOnlyList<ReservationSentNotification>> SendDueToKitchenAsync(CancellationToken cancellationToken = default);

    // Arxa plan: vaxtı keçmiş rezervləri bağlayır. Dəyişən restoranların ID-ləri qaytarılır.
    Task<IReadOnlyList<Guid>> CloseExpiredAsync(CancellationToken cancellationToken = default);
}
