using System;

namespace Restaurant.Domain.Entities;

/// <summary>
/// The amount of one ingredient required to prepare one menu item.
/// QuantityRequired uses the unit configured on the Ingredient.
/// </summary>
public class RecipeItem
{
    public Guid Id { get; private set; }
    public Guid TenantId { get; private set; }
    public Guid MenuItemId { get; private set; }
    public Guid IngredientId { get; private set; }
    public decimal QuantityRequired { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }

    private RecipeItem() { } // EF Core üçün

    public RecipeItem(
        Guid tenantId,
        Guid menuItemId,
        Guid ingredientId,
        decimal quantityRequired)
    {
        if (tenantId == Guid.Empty)
            throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));

        if (menuItemId == Guid.Empty)
            throw new ArgumentException("Menyu yeməyi ID-si boş ola bilməz.", nameof(menuItemId));

        if (ingredientId == Guid.Empty)
            throw new ArgumentException("İnqrediyent ID-si boş ola bilməz.", nameof(ingredientId));

        if (quantityRequired <= 0)
            throw new ArgumentOutOfRangeException(nameof(quantityRequired));

        Id = Guid.NewGuid();
        TenantId = tenantId;
        MenuItemId = menuItemId;
        IngredientId = ingredientId;
        QuantityRequired = quantityRequired;
        CreatedAt = DateTimeOffset.UtcNow;
    }

    public void ChangeQuantity(decimal quantityRequired)
    {
        if (quantityRequired <= 0)
            throw new ArgumentOutOfRangeException(nameof(quantityRequired));

        QuantityRequired = quantityRequired;
    }
}
