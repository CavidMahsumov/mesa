using Restaurant.Application.Features.Ingredients.Dtos;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Ingredients.Queries
{
    public interface IIngredientQueryService
    {
        Task<IReadOnlyList<IngredientDto>> GetAllAsync(
        Guid tenantId,
        CancellationToken cancellationToken = default);

        Task<IReadOnlyList<StockMovementDto>?> GetMovementsAsync(
            Guid tenantId,
            Guid ingredientId,
            int take,
            CancellationToken cancellationToken = default);
    }
}
