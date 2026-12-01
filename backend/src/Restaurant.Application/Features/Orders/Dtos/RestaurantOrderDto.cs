using Restaurant.Domain.Enums;

namespace Restaurant.Application.Features.Orders.Dtos;

public sealed record RestaurantOrderDto(
    Guid Id,
    Guid TableId,
    int TableNumber,
    Guid WaiterId,
    string WaiterName,
    OrderStatus Status,
    DateTimeOffset CreatedAt,
    decimal Subtotal,
    bool ServiceChargeApplied,
    decimal ServiceChargePercent,
    decimal ServiceChargeAmount,
    DiscountType? DiscountType,
    decimal DiscountValue,
    decimal DiscountAmount,
    decimal TotalAmount,
    IReadOnlyList<OrderLineDto> Items,
    // Rezervdə qabaqcadan ödənilib; ödəniləcək məbləğ = TotalAmount − PrepaidAmount (mənfi olmaz).
    decimal PrepaidAmount = 0);

public sealed record OrderLineDto(
    Guid Id,
    string MenuItemName,
    decimal UnitPrice,
    int Quantity,
    KitchenStatus KitchenStatus,
    string? Notes,
    DateTimeOffset SentToKitchenAt,
    Guid? StationId,
    string StationName,
    string? StationIcon,
    bool OrderedByCustomer = false,
    // Balla alınan hədiyyə yemək; adi yeməkdə 0.
    int RedeemedPoints = 0,
    DateTimeOffset? ServedAt = null);
