using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuItems.Commands
{
    public sealed record CreateMenuItemRequest
    (
        Guid MenuCategoryId,
        string Name,
        decimal Price,
        string?Description,
        string?ImageUrl,
        Guid? StationId = null // null = kateqoriyanın məntəqəsi
    );
}
