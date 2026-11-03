using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Persistence;
using System.Security.Claims;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/stock-control")]
[Authorize(Roles = "Admin")]
public sealed class StockControlController : ControllerBase
{
    private readonly RestaurantDbContext _db;
    public StockControlController(RestaurantDbContext db) => _db = db;

    [HttpGet("setting")]
    public async Task<IActionResult> GetSetting(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var enabled = await _db.Tenants
            .Where(x => x.Id == tenantId && x.IsActive)
            .Select(x => (bool?)x.StockControlEnabled)
            .SingleOrDefaultAsync(ct);
        return enabled is null ? NotFound(new { message = "Restaurant was not found." }) : Ok(new { enabled });
    }

    // Bütün reseptlər bir sorğuda: admin paneli hansı yeməyin resepti olmadığını dərhal görsün.
    [HttpGet("recipes")]
    public async Task<IActionResult> GetRecipes(CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var recipes = await _db.RecipeItems
            .AsNoTracking()
            .Where(x => x.TenantId == tenantId)
            .Select(x => new { x.MenuItemId, x.IngredientId, x.QuantityRequired })
            .ToListAsync(ct);
        return Ok(recipes);
    }

    [HttpDelete("menu-items/{menuItemId:guid}/recipe")]
    public async Task<IActionResult> ClearRecipe(Guid menuItemId, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var items = await _db.RecipeItems.Where(x => x.TenantId == tenantId && x.MenuItemId == menuItemId).ToListAsync(ct);
        _db.RecipeItems.RemoveRange(items);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    [HttpPatch("setting")]
    public async Task<IActionResult> SetEnabled([FromBody] StockControlSettingRequest request, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        var tenant = await _db.Tenants.SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive, ct);
        if (tenant is null) return NotFound(new { message = "Restaurant was not found." });
        tenant.SetStockControlEnabled(request.Enabled);
        await _db.SaveChangesAsync(ct);
        return Ok(new { enabled = tenant.StockControlEnabled });
    }

    [HttpPut("menu-items/{menuItemId:guid}/recipe")]
    public async Task<IActionResult> ReplaceRecipe(Guid menuItemId, [FromBody] ReplaceRecipeRequest request, CancellationToken ct)
    {
        if (!Guid.TryParse(User.FindFirstValue("tenant_id"), out var tenantId)) return Forbid();
        if (request.Ingredients is null || request.Ingredients.Count == 0
            || request.Ingredients.Any(x => x.IngredientId == Guid.Empty || x.QuantityRequired <= 0)
            || request.Ingredients.Select(x => x.IngredientId).Distinct().Count() != request.Ingredients.Count)
            return BadRequest(new { message = "Recipe must contain unique ingredients with positive quantities." });

        var menuItemExists = await _db.MenuItems.AnyAsync(x => x.Id == menuItemId && x.TenantId == tenantId && x.IsActive, ct);
        if (!menuItemExists) return NotFound(new { message = "Menu item was not found." });
        var ids = request.Ingredients.Select(x => x.IngredientId).ToArray();
        var ingredients = await _db.Ingredients
            .Where(x => x.TenantId == tenantId && x.IsActive && ids.Contains(x.Id))
            .Select(x => x.Id).ToListAsync(ct);
        if (ingredients.Count != ids.Length) return BadRequest(new { message = "One or more ingredients are missing or inactive." });

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        var old = await _db.RecipeItems.Where(x => x.TenantId == tenantId && x.MenuItemId == menuItemId).ToListAsync(ct);
        _db.RecipeItems.RemoveRange(old);
        await _db.SaveChangesAsync(ct);
        _db.RecipeItems.AddRange(request.Ingredients.Select(x =>
            new RecipeItem(tenantId, menuItemId, x.IngredientId, x.QuantityRequired)));
        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return NoContent();
    }
}

public sealed record StockControlSettingRequest(bool Enabled);
public sealed record ReplaceRecipeRequest(IReadOnlyList<RecipeIngredientRequest> Ingredients);
public sealed record RecipeIngredientRequest(Guid IngredientId, decimal QuantityRequired);
