using Restaurant.Domain.Enums;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Ingredients.Commands
{
    public sealed record CreateIngredientRequest
    (
           string Name,
           UnitOfMeasure Unit,
           decimal MinimumQuantity = 0
    );
}
