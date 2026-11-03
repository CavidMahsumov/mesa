using System;
using Restaurant.Domain.Enums;

namespace Restaurant.Domain.Entities;

public class Ingredient
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public string Name { get; private set; } = null!;
    public UnitOfMeasure Unit { get; private set; }
    public decimal CurrentQuantity { get; private set; }
    public decimal MinimumQuantity { get; private set; }
    public bool IsActive { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? UpdatedAt { get; private set; }

    private Ingredient() { } // EF Core üçün

    public Ingredient(
        Guid tenantId,
        string name,
        UnitOfMeasure unit,
        decimal minimumQuantity = 0)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException(
                "Tenant ID cannot be empty.",
                nameof(tenantId));

        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException(
                "Ingredient name cannot be empty.",
                nameof(name));

        if (minimumQuantity < 0)
            throw new ArgumentOutOfRangeException(
                nameof(minimumQuantity));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        Name = name.Trim();
        Unit = unit;
        CurrentQuantity = 0;
        MinimumQuantity = minimumQuantity;
        IsActive = true;
        CreatedAt = DateTimeOffset.UtcNow;
    }

    public void Update(string name, UnitOfMeasure unit, decimal minimumQuantity)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Ingredient name cannot be empty.", nameof(name));
        if (minimumQuantity < 0)
            throw new ArgumentOutOfRangeException(nameof(minimumQuantity));
        // Anbarda məhsul varkən ölçü vahidini dəyişmək miqdarı mənasız edir (5 kq birdən 5 qram olar).
        if (unit != Unit && CurrentQuantity != 0)
            throw new InvalidOperationException(
                "Unit of measure can only be changed when the stock is empty.");

        Name = name.Trim();
        Unit = unit;
        MinimumQuantity = minimumQuantity;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public void SetActive(bool isActive)
    {
        IsActive = isActive;
        UpdatedAt = DateTimeOffset.UtcNow;
    }

    public StockMovement ApplyMovement(
        decimal quantityChange,
        StockMovementType type,
        Guid? createdByUserId = null,
        string? note = null,
        Guid? orderItemId = null)
    {
        if (quantityChange == 0)
            throw new ArgumentOutOfRangeException(
                nameof(quantityChange));

        if (type == StockMovementType.Restock && quantityChange < 0)
            throw new ArgumentException(
                "Restock quantity must be positive.",
                nameof(quantityChange));

        if ((type is StockMovementType.Consumed or StockMovementType.Waste)
            && quantityChange > 0)
            throw new ArgumentException(
                "Consumed and waste quantities must be negative.",
                nameof(quantityChange));

        if (type == StockMovementType.Returned && quantityChange < 0)
            throw new ArgumentException(
                "Returned quantity must be positive.",
                nameof(quantityChange));

        if ((type is StockMovementType.Consumed or StockMovementType.Returned)
            && (!orderItemId.HasValue || orderItemId.Value == Guid.Empty))
            throw new ArgumentException(
                "Order item ID is required for this stock movement.",
                nameof(orderItemId));

        if (orderItemId.HasValue && orderItemId.Value == Guid.Empty)
            throw new ArgumentException(
                "Order item ID cannot be empty.",
                nameof(orderItemId));

        var updatedQuantity = CurrentQuantity + quantityChange;

        if (updatedQuantity < 0)
            throw new InvalidOperationException(
                "Stock quantity cannot be negative.");

        CurrentQuantity = updatedQuantity;
        UpdatedAt = DateTimeOffset.UtcNow;

        return new StockMovement(
            TenantId,
            Id,
            quantityChange,
            type,
            createdByUserId,
            note,
            orderItemId);
    }
}