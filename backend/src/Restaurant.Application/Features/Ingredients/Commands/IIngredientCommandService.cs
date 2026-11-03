using Restaurant.Application.Features.Ingredients.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Ingredients.Commands
{
    public interface IIngredientCommandService
    {
        Task<IngredientDto> CreateAsync(
        Guid tenantId,
        CreateIngredientRequest request,
        CancellationToken cancellationToken = default);

        Task<IngredientDto?> RestockAsync(
            Guid tenantId,
            Guid ingredientId,
            Guid userId,
            RestockIngredientRequest request,
            CancellationToken cancellationToken = default);

        Task<IngredientDto?> UpdateAsync(
            Guid tenantId,
            Guid ingredientId,
            UpdateIngredientRequest request,
            CancellationToken cancellationToken = default);

        Task<IngredientDto?> SetActiveAsync(
            Guid tenantId,
            Guid ingredientId,
            bool isActive,
            CancellationToken cancellationToken = default);

        Task<IngredientDto?> CountAsync(
            Guid tenantId,
            Guid ingredientId,
            Guid userId,
            CountIngredientRequest request,
            CancellationToken cancellationToken = default);

        Task<IngredientDto?> WasteAsync(
            Guid tenantId,
            Guid ingredientId,
            Guid userId,
            WasteIngredientRequest request,
            CancellationToken cancellationToken = default);
    }
}
