namespace Restaurant.Application.Features.Tables.Dtos;

public sealed record TableDto(
    Guid Id,
    int Number,
    int Capacity,
    decimal PositionX,
    decimal PositionY,
    bool IsActive,
    Guid? CurrentWaiterId = null,
    string? CurrentWaiterName = null,
    decimal? OpenOrderTotal = null,
    DateTimeOffset? OpenedAt = null,
    int CookingItemCount = 0,
    string? QrToken=null,
    // Açıq hesabda müştərinin özü QR ilə sifariş etdiyi yeməklərin sayı.
    int CustomerItemCount = 0);