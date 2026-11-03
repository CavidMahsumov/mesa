using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuCategories.Commands
{
    public sealed record UpdateMenuCategoryRequest
    (
          string Name,
          int SortOrder,
          string? Description,
          Guid? StationId = null // null = əsas mətbəx
    );
}
