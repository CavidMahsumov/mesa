namespace Restaurant.Application.Features.Tables.Dtos;

public sealed record TableDto(
    Guid Id,
    int Number,
    int Capacity,
    decimal PositionX,
    decimal PositionY,
    bool IsActive,
    // Masada açıq hesab varsa, ona xidmət edən ofisiant; boş masada null.
    Guid? CurrentWaiterId = null,
    string? CurrentWaiterName = null);