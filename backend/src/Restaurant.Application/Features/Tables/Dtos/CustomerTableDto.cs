using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Tables.Dtos
{
    public sealed record CustomerTableDto
    (
      Guid TableId,
      int TableNumber,
      int Capacity,
      Guid RestaurantId,
      string RestaurantName
    );
}
