using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Ingredients.Commands;
using Restaurant.Application.Features.Ingredients.Dtos;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.Ingredients
{
    public class IngredientCommandService : IIngredientCommandService
    {
        private readonly RestaurantDbContext _dbContext;
        public IngredientCommandService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }
        public async Task<IngredientDto> CreateAsync(
     Guid tenantId,
     CreateIngredientRequest request,
     CancellationToken cancellationToken = default)
        {
            if (tenantId == Guid.Empty)
                throw new ArgumentException("Tenant ID cannot be empty.", nameof(tenantId));

            ArgumentNullException.ThrowIfNull(request);

            if (string.IsNullOrWhiteSpace(request.Name))
                throw new ArgumentException("Ingredient name cannot be empty.", nameof(request));

            if (!Enum.IsDefined(typeof(UnitOfMeasure), request.Unit))
                throw new ArgumentOutOfRangeException(
                    nameof(request.Unit),
                    "Unit of measure is invalid.");

            var tenantIsActive = await _dbContext.Tenants
                .AnyAsync(
                    tenant => tenant.Id == tenantId && tenant.IsActive,
                    cancellationToken);

            if (!tenantIsActive)
                throw new InvalidOperationException(
                    "Restaurant was not found or is inactive.");

            var normalizedName = request.Name.Trim().ToLower();

            var ingredientExists = await _dbContext.Ingredients
                .AnyAsync(
                    ingredient =>
                        ingredient.TenantId == tenantId
                        && ingredient.Name.ToLower() == normalizedName,
                    cancellationToken);

            if (ingredientExists)
                throw new InvalidOperationException(
                    "An ingredient with this name already exists.");

            var ingredient = new Ingredient(
                tenantId,
                request.Name,
                request.Unit,
                request.MinimumQuantity);

            _dbContext.Ingredients.Add(ingredient);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return new IngredientDto(
                ingredient.Id,
                ingredient.Name,
                ingredient.Unit,
                ingredient.CurrentQuantity,
                ingredient.MinimumQuantity,
                ingredient.IsActive);
        }

        public async Task<IngredientDto?> RestockAsync(
            Guid tenantId,
            Guid ingredientId,
            Guid userId,
            RestockIngredientRequest request,
            CancellationToken cancellationToken = default)
        {
            if (tenantId == Guid.Empty || ingredientId == Guid.Empty || userId == Guid.Empty)
                throw new ArgumentException("Tenant, ingredient, and user IDs are required.");
            ArgumentNullException.ThrowIfNull(request);
            if (request.Quantity <= 0)
                throw new ArgumentOutOfRangeException(nameof(request.Quantity), "Restock quantity must be greater than zero.");

            var ingredient = await _dbContext.Ingredients.SingleOrDefaultAsync(
                x => x.Id == ingredientId && x.TenantId == tenantId && x.IsActive,
                cancellationToken);
            if (ingredient is null) return null;

            _dbContext.StockMovements.Add(ingredient.ApplyMovement(
                request.Quantity, StockMovementType.Restock, userId, request.Note));
            await _dbContext.SaveChangesAsync(cancellationToken);
            return ToDto(ingredient);
        }

        public async Task<IngredientDto?> UpdateAsync(
            Guid tenantId,
            Guid ingredientId,
            UpdateIngredientRequest request,
            CancellationToken cancellationToken = default)
        {
            ArgumentNullException.ThrowIfNull(request);
            if (!Enum.IsDefined(typeof(UnitOfMeasure), request.Unit))
                throw new ArgumentOutOfRangeException(nameof(request.Unit), "Unit of measure is invalid.");

            var ingredient = await _dbContext.Ingredients.SingleOrDefaultAsync(
                x => x.Id == ingredientId && x.TenantId == tenantId, cancellationToken);
            if (ingredient is null) return null;

            var normalizedName = (request.Name ?? string.Empty).Trim().ToLower();
            var nameTaken = await _dbContext.Ingredients.AnyAsync(
                x => x.TenantId == tenantId && x.Id != ingredientId && x.Name.ToLower() == normalizedName,
                cancellationToken);
            if (nameTaken)
                throw new InvalidOperationException("An ingredient with this name already exists.");

            ingredient.Update(request.Name!, request.Unit, request.MinimumQuantity);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return ToDto(ingredient);
        }

        public async Task<IngredientDto?> SetActiveAsync(
            Guid tenantId,
            Guid ingredientId,
            bool isActive,
            CancellationToken cancellationToken = default)
        {
            var ingredient = await _dbContext.Ingredients.SingleOrDefaultAsync(
                x => x.Id == ingredientId && x.TenantId == tenantId, cancellationToken);
            if (ingredient is null) return null;

            ingredient.SetActive(isActive);
            await _dbContext.SaveChangesAsync(cancellationToken);
            return ToDto(ingredient);
        }

        public async Task<IngredientDto?> CountAsync(
            Guid tenantId,
            Guid ingredientId,
            Guid userId,
            CountIngredientRequest request,
            CancellationToken cancellationToken = default)
        {
            ArgumentNullException.ThrowIfNull(request);
            if (request.ActualQuantity < 0)
                throw new ArgumentOutOfRangeException(nameof(request.ActualQuantity), "Actual quantity cannot be negative.");

            var ingredient = await _dbContext.Ingredients.SingleOrDefaultAsync(
                x => x.Id == ingredientId && x.TenantId == tenantId && x.IsActive, cancellationToken);
            if (ingredient is null) return null;

            // Sayımda fərq yoxdursa, hərəkət yazmırıq — tarixçəni boş sətirlərlə doldurmayaq.
            var difference = request.ActualQuantity - ingredient.CurrentQuantity;
            if (difference != 0)
            {
                _dbContext.StockMovements.Add(ingredient.ApplyMovement(
                    difference, StockMovementType.Adjustment, userId, request.Note ?? "Stock count"));
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            return ToDto(ingredient);
        }

        public async Task<IngredientDto?> WasteAsync(
            Guid tenantId,
            Guid ingredientId,
            Guid userId,
            WasteIngredientRequest request,
            CancellationToken cancellationToken = default)
        {
            ArgumentNullException.ThrowIfNull(request);
            if (request.Quantity <= 0)
                throw new ArgumentOutOfRangeException(nameof(request.Quantity), "Waste quantity must be greater than zero.");

            var ingredient = await _dbContext.Ingredients.SingleOrDefaultAsync(
                x => x.Id == ingredientId && x.TenantId == tenantId && x.IsActive, cancellationToken);
            if (ingredient is null) return null;

            _dbContext.StockMovements.Add(ingredient.ApplyMovement(
                -request.Quantity, StockMovementType.Waste, userId, request.Note));
            await _dbContext.SaveChangesAsync(cancellationToken);
            return ToDto(ingredient);
        }

        private static IngredientDto ToDto(Ingredient ingredient) =>
            new(ingredient.Id, ingredient.Name, ingredient.Unit,
                ingredient.CurrentQuantity, ingredient.MinimumQuantity, ingredient.IsActive);
    }
}
