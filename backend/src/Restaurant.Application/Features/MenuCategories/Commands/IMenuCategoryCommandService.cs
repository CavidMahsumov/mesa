using Restaurant.Application.Features.MenuCategories.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuCategories.Commands
{
    public interface IMenuCategoryCommandService
    {
        Task<MenuCategoryDto> CreateAsync(
        Guid tenantId,
        CreateMenuCategoryRequest request,
        CancellationToken cancellationToken = default);

        Task<MenuCategoryDto?> UpdateAsync(
            Guid tenantId,
            Guid categoryId,
            UpdateMenuCategoryRequest request,
            CancellationToken cancellationToken = default);

        // İçində yemək olan kateqoriya silinmir (InvalidOperationException). Kateqoriya tapılmasa false.
        Task<bool> DeleteAsync(
            Guid tenantId,
            Guid categoryId,
            CancellationToken cancellationToken = default);

        Task<bool> SetActiveAsync(
            Guid tenantId,
            Guid categoryId,
            bool isActive,
            CancellationToken cancellationToken = default);
    }
}
