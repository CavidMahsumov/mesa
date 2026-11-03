using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Orders.Dtos
{
    public sealed record OrderItemReadyNotification
    (
        Guid OrderId,
        Guid OrderItemId,
        Guid WaiterId,
        int TableNumber,
        string MenuItemName,
        int Quantity,
        string StationName,
        string? StationIcon
    );
}
