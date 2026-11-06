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
      int Tablenumber,
      int Capacity,
      Guid RestauranId,
      string RestaurantName
    );
}
