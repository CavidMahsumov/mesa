using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.MenuCategories.Dtos;
using Restaurant.Application.Features.MenuCategories.Queries;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.MenuCategories
{
    public class MenuCategoryQueryService : IMenuCategoryQueryService
    {
        private readonly RestaurantDbContext _dbContext;

        public MenuCategoryQueryService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<IReadOnlyList<MenuCategoryDto>> GetAllAsync(
            Guid tenantId,
            CancellationToken cancellationToken = default)
        {
            return await _dbContext.MenuCategories
                .AsNoTracking()
                .Where(category => category.TenantId == tenantId)
                .OrderBy(category => category.SortOrder)
                .Select(category => new MenuCategoryDto(
                    category.Id,
                    category.Name,
                    category.Description,
                    category.SortOrder,
                    category.IsActive,
                    category.StationId))
                .ToListAsync(cancellationToken);
        }

        public async Task<MenuCategoryDto?> GetByIdAsync(
            Guid tenantId,
            Guid categoryId,
            CancellationToken cancellationToken = default)
        {
            return await _dbContext.MenuCategories
                .AsNoTracking()
                .Where(category =>
                    category.Id == categoryId &&
                    category.TenantId == tenantId)
                .Select(category => new MenuCategoryDto(
                    category.Id,
                    category.Name,
                    category.Description,
                    category.SortOrder,
                    category.IsActive,
                    category.StationId))
                .FirstOrDefaultAsync(cancellationToken);
        }
    }
}
