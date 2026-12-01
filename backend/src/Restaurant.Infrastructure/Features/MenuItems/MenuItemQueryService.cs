using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.MenuItems.Dtos;
using Restaurant.Application.Features.MenuItems.Queries;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.MenuItems
{
    public sealed class MenuItemQueryService : IMenuItemQueryService
    {
        private readonly RestaurantDbContext _dbContext;

        public MenuItemQueryService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<IReadOnlyList<MenuItemDto>> GetAllAsync(
            Guid tenantId,
            CancellationToken cancellationToken = default)
        {
            return await (
                from item in _dbContext.MenuItems.AsNoTracking()
                join category in _dbContext.MenuCategories.AsNoTracking()
                    on item.MenuCategoryId equals category.Id
                where item.TenantId == tenantId
                      && item.IsActive
                      && category.TenantId == tenantId
                      && category.IsActive
                orderby category.SortOrder, item.Name
                select new MenuItemDto(
                    item.Id,
                    item.MenuCategoryId,
                    item.Name,
                    item.Description,
                    item.Price,
                    item.ImageUrl,
                    item.IsAvailable,
                    item.StationId,
                    item.RewardPoints
                )
            ).ToListAsync(cancellationToken);
        }

        public async Task<IReadOnlyList<MenuItemDto>> GetOrderableAsync(
            Guid tenantId,
            CancellationToken cancellationToken = default)
        {
            var items = (await GetAllAsync(tenantId, cancellationToken)).Where(item => item.IsAvailable).ToList();

            var stockControlEnabled = await _dbContext.Tenants
                .Where(tenant => tenant.Id == tenantId)
                .Select(tenant => tenant.StockControlEnabled)
                .SingleOrDefaultAsync(cancellationToken);
            if (!stockControlEnabled) return items;

            var withRecipe = (await _dbContext.RecipeItems
                .Where(recipe => recipe.TenantId == tenantId)
                .Select(recipe => recipe.MenuItemId)
                .Distinct()
                .ToListAsync(cancellationToken))
                .ToHashSet();
            return items.Where(item => withRecipe.Contains(item.Id)).ToList();
        }

        public async Task<MenuItemDto?> GetByIdAsync(
            Guid tenantId,
            Guid menuItemId,
            CancellationToken cancellationToken = default)
        {
            return await (
                from item in _dbContext.MenuItems.AsNoTracking()
                join category in _dbContext.MenuCategories.AsNoTracking()
                    on item.MenuCategoryId equals category.Id
                where item.Id == menuItemId
                      && item.TenantId == tenantId
                      && item.IsActive
                      && category.TenantId == tenantId
                      && category.IsActive
                select new MenuItemDto(
                    item.Id,
                    item.MenuCategoryId,
                    item.Name,
                    item.Description,
                    item.Price,
                    item.ImageUrl,
                    item.IsAvailable,
                    item.StationId,
                    item.RewardPoints
                )
            ).FirstOrDefaultAsync(cancellationToken);
        }
 
    }
}
