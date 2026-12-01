using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.MenuItems.Dtos
{
    public sealed record MenuItemDto
    (
        Guid Id,
        Guid MenuCategoryId,
        string Name,
        string? Description,
        decimal Price,
        string? ImageUrl,
        bool IsAvailable,
        Guid? StationId,
        // Hədiyyə qiyməti (balla); null = balla alınmır.
        int? RewardPoints
    );
}
