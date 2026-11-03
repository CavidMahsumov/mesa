using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Ingredients.Dtos;
using Restaurant.Application.Features.Ingredients.Queries;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.Ingredients
{
    public class IngredientQueryService : IIngredientQueryService
    {
        private readonly RestaurantDbContext _dbContext;

        public IngredientQueryService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<IReadOnlyList<IngredientDto>> GetAllAsync(Guid tenantId, CancellationToken cancellationToken = default)
        {
            if (tenantId == Guid.Empty)
                throw new ArgumentException("Tenant ID cannot be empty.", nameof(tenantId));

            return await _dbContext.Ingredients
                .AsNoTracking()
                .Where(ingredient => ingredient.TenantId == tenantId)
                .OrderBy(ingredient => ingredient.Name)
                .Select(ingredient => new IngredientDto(
                    ingredient.Id,
                    ingredient.Name,
                    ingredient.Unit,
                    ingredient.CurrentQuantity,
                    ingredient.MinimumQuantity,
                    ingredient.IsActive))
                .ToListAsync(cancellationToken);
        }

        public async Task<IReadOnlyList<StockMovementDto>?> GetMovementsAsync(
            Guid tenantId,
            Guid ingredientId,
            int take,
            CancellationToken cancellationToken = default)
        {
            var exists = await _dbContext.Ingredients
                .AnyAsync(x => x.Id == ingredientId && x.TenantId == tenantId, cancellationToken);
            if (!exists) return null;

            var movements = await _dbContext.StockMovements
                .AsNoTracking()
                .Where(x => x.TenantId == tenantId && x.IngredientId == ingredientId)
                .OrderByDescending(x => x.CreatedAt)
                .Take(Math.Clamp(take, 1, 200))
                .ToListAsync(cancellationToken);

            var userIds = movements
                .Where(x => x.CreatedByUserId.HasValue)
                .Select(x => x.CreatedByUserId!.Value)
                .Distinct()
                .ToArray();
            var userNames = await _dbContext.Users
                .AsNoTracking()
                .Where(user => user.TenantId == tenantId && userIds.Contains(user.Id))
                .ToDictionaryAsync(user => user.Id, user => user.FullName, cancellationToken);

            return movements
                .Select(x => new StockMovementDto(
                    x.Id,
                    x.Type,
                    x.QuantityChange,
                    x.Note,
                    x.CreatedByUserId.HasValue ? userNames.GetValueOrDefault(x.CreatedByUserId.Value) : null,
                    x.CreatedAt))
                .ToList();
        }
    }
}
