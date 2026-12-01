using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.MenuItems.Commands;
using Restaurant.Application.Features.MenuItems.Dtos;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Features.Stations;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.MenuItems
{
    public sealed class MenuItemCommandService : IMenuItemCommandService
    {
        private readonly RestaurantDbContext _dbContext;

        public MenuItemCommandService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<MenuItemDto> CreateAsync(
    Guid tenantId,
    CreateMenuItemRequest request,
    CancellationToken cancellationToken = default)
        {
            var category = await _dbContext.MenuCategories
                .FirstOrDefaultAsync(
                    category => category.Id == request.MenuCategoryId
                        && category.TenantId == tenantId
                        && category.IsActive,
                    cancellationToken);

            if (category is null)
                throw new InvalidOperationException(
                    "The menu category was not found or is inactive.");

            await _dbContext.EnsureActiveStationAsync(tenantId, request.StationId, cancellationToken);

            var item = new MenuItem(
                tenantId,
                request.MenuCategoryId,
                request.Name,
                request.Price,
                request.Description,
                request.ImageUrl);
            item.SetStation(request.StationId);

            _dbContext.MenuItems.Add(item);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return ToDto(item);
        }

        public async Task<MenuItemDto?> UpdateAsync(
            Guid tenantId,
            Guid menuItemId,
            UpdateMenuItemRequest request,
            CancellationToken cancellationToken = default)
        {
            var item = await _dbContext.MenuItems
                .FirstOrDefaultAsync(
                    item => item.Id == menuItemId
                        && item.TenantId == tenantId
                        && item.IsActive,
                    cancellationToken);

            if (item is null)
                return null;

            var categoryExists = await _dbContext.MenuCategories
                .AnyAsync(
                    category => category.Id == request.MenuCategoryId
                        && category.TenantId == tenantId
                        && category.IsActive,
                    cancellationToken);

            if (!categoryExists)
                throw new InvalidOperationException(
                    "The menu category was not found or is inactive.");

            await _dbContext.EnsureActiveStationAsync(tenantId, request.StationId, cancellationToken);

            item.UpdateDetails(
                request.MenuCategoryId,
                request.Name,
                request.Price,
                request.Description,
                request.ImageUrl);
            item.SetStation(request.StationId);

            await _dbContext.SaveChangesAsync(cancellationToken);

            return ToDto(item);
        }

        public async Task<bool> SetAvailabilityAsync(
            Guid tenantId,
            Guid menuItemId,
            bool isAvailable,
            CancellationToken cancellationToken = default)
        {
            var item = await FindActiveItemAsync(
                tenantId,
                menuItemId,
                cancellationToken);

            if (item is null)
                return false;

            item.SetAvailability(isAvailable);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return true;
        }

        public async Task<bool> SetRewardPointsAsync(
            Guid tenantId,
            Guid menuItemId,
            int? points,
            CancellationToken cancellationToken = default)
        {
            var item = await FindActiveItemAsync(tenantId, menuItemId, cancellationToken);
            if (item is null)
                return false;

            item.SetRewardPoints(points);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return true;
        }

        public async Task SetRewardPointsAsync(
            Guid tenantId,
            IReadOnlyDictionary<Guid, int?> pointsByMenuItemId,
            CancellationToken cancellationToken = default)
        {
            var ids = pointsByMenuItemId.Keys.ToArray();
            var items = await _dbContext.MenuItems
                .Where(item => item.TenantId == tenantId && item.IsActive && ids.Contains(item.Id))
                .ToListAsync(cancellationToken);
            if (items.Count != ids.Length)
                throw new InvalidOperationException("Yeməklərdən biri artıq menyuda yoxdur. Siyahını yenilə.");

            foreach (var item in items)
                item.SetRewardPoints(pointsByMenuItemId[item.Id]);
            await _dbContext.SaveChangesAsync(cancellationToken);
        }

        public async Task<bool> DeactivateAsync(
            Guid tenantId,
            Guid menuItemId,
            CancellationToken cancellationToken = default)
        {
            var item = await FindActiveItemAsync(
                tenantId,
                menuItemId,
                cancellationToken);

            if (item is null)
                return false;

            item.SetActive(false);
            await _dbContext.SaveChangesAsync(cancellationToken);

            return true;
        }

        private Task<MenuItem?> FindActiveItemAsync(
            Guid tenantId,
            Guid menuItemId,
            CancellationToken cancellationToken)
        {
            return _dbContext.MenuItems.FirstOrDefaultAsync(
                item => item.Id == menuItemId
                    && item.TenantId == tenantId
                    && item.IsActive,
                cancellationToken);
        }

        private static MenuItemDto ToDto(MenuItem item)
        {
            return new MenuItemDto(
                item.Id,
                item.MenuCategoryId,
                item.Name,
                item.Description,
                item.Price,
                item.ImageUrl,
                item.IsAvailable,
                item.StationId,
                item.RewardPoints);
        }

    }
}
