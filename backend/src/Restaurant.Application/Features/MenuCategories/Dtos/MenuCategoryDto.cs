using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuCategories.Dtos
{
    public sealed record MenuCategoryDto
    (
           Guid Id,
            string Name,
            string? Description,
            int SortOrder,
            bool IsActive,
            Guid? StationId
    );
}
