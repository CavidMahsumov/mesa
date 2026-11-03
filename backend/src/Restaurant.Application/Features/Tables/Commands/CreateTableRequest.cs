using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Tables.Commands
{
    public sealed record CreateTableRequest
    (
            int Number,
            int Capacity,
            decimal PositionX,
            decimal PositionY

    );
}
