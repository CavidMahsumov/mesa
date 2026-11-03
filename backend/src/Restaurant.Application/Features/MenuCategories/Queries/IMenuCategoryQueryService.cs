using Restaurant.Application.Features.MenuCategories.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuCategories.Queries
{
    public interface IMenuCategoryQueryService
    {
        Task<IReadOnlyList<MenuCategoryDto>> GetAllAsync(
        Guid tenantId,
        CancellationToken cancellationToken = default);

        Task<MenuCategoryDto?> GetByIdAsync(
            Guid tenantId,
            Guid categoryId,
            CancellationToken cancellationToken = default);
    }
}
