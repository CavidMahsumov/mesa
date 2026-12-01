using Restaurant.Domain.Enums;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Orders.Dtos
{
    public sealed record CustomerOrderLineDto(
        Guid Id,
        string MenuItemName,
        int Quantity,
        decimal UnitPrice,
        KitchenStatus KitchenStatus,
        string? Notes,
        DateTimeOffset SentToKitchenAt,
        int RedeemedPoints = 0);
}
