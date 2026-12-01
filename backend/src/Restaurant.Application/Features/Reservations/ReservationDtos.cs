using Restaurant.Domain.Enums;

namespace Restaurant.Application.Features.Reservations;

public sealed record ReservationItemRequest(Guid MenuItemId, int Quantity, string? Notes);

public sealed record CreateReservationRequest(
    Guid RestaurantId,
    Guid TableId,
    DateTimeOffset StartsAt,
    int PartySize,
    string? Notes,
    IReadOnlyList<ReservationItemRequest>? Items,
    // Müştərinin ekranda gördüyü məbləğ; server başqa məbləğ hesablasa, ödəniş tutulmur.
    decimal ExpectedAmount);

public sealed record ReservableRestaurantDto(
    Guid Id,
    string Name,
    decimal Deposit,
    int PrepayPercent,
    int FreeCancelHours,
    int DurationMinutes);

public sealed record ReservableTableDto(Guid Id, int Number, int Capacity);

// Exact = false: istənilən ölçüdə boş masa yoxdur, daha böyükləri göstərilir.
public sealed record TableAvailabilityDto(bool Exact, IReadOnlyList<ReservableTableDto> Tables);

public sealed record ReservationLineDto(Guid MenuItemId, string MenuItemName, decimal UnitPrice, int Quantity, string? Notes);

public sealed record ReservationDto(
    Guid Id,
    Guid RestaurantId,
    string RestaurantName,
    Guid TableId,
    int TableNumber,
    string CustomerName,
    string CustomerPhone,
    int PartySize,
    DateTimeOffset StartsAt,
    DateTimeOffset? EndsAt,
    ReservationStatus Status,
    string? Notes,
    DateTimeOffset FreeCancelUntil,
    decimal PaidAmount,
    decimal RefundedAmount,
    ReservationPaymentStatus PaymentStatus,
    Guid? RestaurantOrderId,
    DateTimeOffset? SentToKitchenAt,
    string? KitchenIssue,
    decimal ItemsTotal,
    IReadOnlyList<ReservationLineDto> Items);

// Mətbəx/bar ekranındakı məlumat kartı: hələ növbəyə düşməyib, "Hazırdır" basılmır.
public sealed record KitchenReservationDto(
    Guid Id,
    int TableNumber,
    string CustomerName,
    int PartySize,
    DateTimeOffset StartsAt,
    DateTimeOffset SendAt,
    string? KitchenIssue,
    IReadOnlyList<ReservationLineDto> Items);

// Arxa plan işçisinin nəticəsi — kimə bildiriş göndəriləcəyi.
public sealed record ReservationSentNotification(
    Guid TenantId,
    Guid WaiterId,
    int TableNumber,
    string CustomerName,
    DateTimeOffset StartsAt,
    int ItemCount);
