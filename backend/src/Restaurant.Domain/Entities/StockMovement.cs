using System;
using Restaurant.Domain.Enums;

namespace Restaurant.Domain.Entities;

public class StockMovement
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid IngredientId { get; private set; }
    public decimal QuantityChange { get; private set; }
    public StockMovementType Type { get; private set; }
    public string? Note { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public Guid? OrderItemId { get; private set; }

    private StockMovement() { } // EF Core üçün

    internal StockMovement(
        Guid tenantId,
        Guid ingredientId,
        decimal quantityChange,
        StockMovementType type,
        Guid? createdByUserId,
        string? note,
        Guid? orderItemId)
    {
        Id = Guid.NewGuid();
        TenantId = tenantId;
        IngredientId = ingredientId;
        QuantityChange = quantityChange;
        Type = type;
        CreatedByUserId = createdByUserId;
        Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        CreatedAt = DateTimeOffset.UtcNow;
        OrderItemId = orderItemId;

    }
}
