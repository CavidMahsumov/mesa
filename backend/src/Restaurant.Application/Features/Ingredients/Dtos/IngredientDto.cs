using Restaurant.Domain.Enums;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Ingredients.Dtos
{
    public sealed record IngredientDto
    (
        Guid Id,
        string Name,
        UnitOfMeasure Unit,
        decimal CurrentQuantity,
        decimal MinimumQuantity,
        bool IsActive
    );
}
