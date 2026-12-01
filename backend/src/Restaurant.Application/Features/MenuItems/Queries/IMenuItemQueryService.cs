using Restaurant.Application.Features.MenuItems.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuItems.Queries
{
    public interface IMenuItemQueryService
    {
        Task<IReadOnlyList<MenuItemDto>> GetAllAsync(
        Guid tenantId,
        CancellationToken cancellationToken = default);

        // Hazırda həqiqətən sifariş verilə bilən yeməklər: mövcuddur və anbar nəzarəti açıqdırsa, resepti var.
        Task<IReadOnlyList<MenuItemDto>> GetOrderableAsync(
            Guid tenantId,
            CancellationToken cancellationToken = default);

        Task<MenuItemDto?> GetByIdAsync(
            Guid tenantId,
            Guid menuItemId,
            CancellationToken cancellationToken = default);
    }
}
