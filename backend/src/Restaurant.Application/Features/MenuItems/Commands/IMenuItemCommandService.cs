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

        Task<bool> DeactivateAsync(
            Guid tenantId,
            Guid menuItemId,
            CancellationToken cancellationToken = default);
    }
}
