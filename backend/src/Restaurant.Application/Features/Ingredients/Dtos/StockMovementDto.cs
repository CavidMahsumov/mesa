using Restaurant.Domain.Enums;

namespace Restaurant.Application.Features.Ingredients.Dtos;

public sealed record StockMovementDto(
    Guid Id,
    StockMovementType Type,
    decimal QuantityChange,
    string? Note,
    string? CreatedByName,
    DateTimeOffset CreatedAt);
