using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.MenuCategories.Commands;
using Restaurant.Application.Features.MenuCategories.Dtos;
using Restaurant.Infrastructure.Features.Stations;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.MenuCategories
{
    public class MenuCategoryCommandService : IMenuCategoryCommandService
    {
        private readonly RestaurantDbContext _dbContext;

        public MenuCategoryCommandService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<MenuCategoryDto> CreateAsync(
            Guid tenantId,
            CreateMenuCategoryRequest request,
            CancellationToken cancellationToken = default)
        {
            await _dbContext.EnsureActiveStationAsync(tenantId, request.StationId, cancellationToken);

            var category = new Restaurant.Domain.Entities.MenuCategory(
                tenantId,
                request.Name,
                request.SortOrder,
                request.Description);
            category.SetStation(request.StationId);

            _dbContext.MenuCategories.Add(category);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return ToDto(category);
        }

        public async Task<MenuCategoryDto?> UpdateAsync(
            Guid tenantId,
            Guid categoryId,
            UpdateMenuCategoryRequest request,
            CancellationToken cancellationToken = default)
        {
            var category = await _dbContext.MenuCategories
                .FirstOrDefaultAsync(
                    category => category.Id == categoryId
                        && category.TenantId == tenantId,
                    cancellationToken);

            if (category is null)
                return null;

            await _dbContext.EnsureActiveStationAsync(tenantId, request.StationId, cancellationToken);

            category.UpdateDetails(request.Name, request.Description);
            category.ChangeSortOrder(request.SortOrder);
            category.SetStation(request.StationId);

            await _dbContext.SaveChangesAsync(cancellationToken);

            return ToDto(category);
        }

        public async Task<bool> SetActiveAsync(
            Guid tenantId,
            Guid categoryId,
            bool isActive,
            CancellationToken cancellationToken = default)
        {
            var category = await _dbContext.MenuCategories
                .FirstOrDefaultAsync(
                    category => category.Id == categoryId
                        && category.TenantId == tenantId,
                    cancellationToken);

            if (category is null)
                return false;

            category.SetActive(isActive);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return true;
        }

        private static MenuCategoryDto ToDto(
            Restaurant.Domain.Entities.MenuCategory category)
        {
            return new MenuCategoryDto(
                category.Id,
                category.Name,
                category.Description,
                category.SortOrder,
                category.IsActive,
                category.StationId);
        }
    }
}
