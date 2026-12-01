using Restaurant.Application.Features.MenuItems.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuItems.Commands
{
    public interface IMenuItemCommandService
    {
        Task<MenuItemDto> CreateAsync(
      Guid tenantId,
      CreateMenuItemRequest request,
      CancellationToken cancellationToken = default);

        Task<MenuItemDto?> UpdateAsync(
            Guid tenantId,
            Guid menuItemId,
            UpdateMenuItemRequest request,
            CancellationToken cancellationToken = default);

        Task<bool> SetAvailabilityAsync(
            Guid tenantId,
            Guid menuItemId,
            bool isAvailable,
            CancellationToken cancellationToken = default);

        // points = null — yemək hədiyyə siyahısından çıxır.
        Task<bool> SetRewardPointsAsync(
            Guid tenantId,
            Guid menuItemId,
            int? points,
            CancellationToken cancellationToken = default);

        // Bir neçə yeməyin bal qiyməti birlikdə: biri səhvdirsə, heç biri yazılmır.
        Task SetRewardPointsAsync(
            Guid tenantId,
            IReadOnlyDictionary<Guid, int?> pointsByMenuItemId,
            CancellationToken cancellationToken = default);

        Task<bool> DeactivateAsync(
            Guid tenantId,
            Guid menuItemId,
            CancellationToken cancellationToken = default);
    }
}
