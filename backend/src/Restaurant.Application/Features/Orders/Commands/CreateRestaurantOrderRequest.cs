using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Orders.Commands
{
    public sealed record CreateRestaurantOrderRequest(
        Guid TableId,
        string? Notes,
        IReadOnlyList<CreateOrderItemRequest> Items,
        bool ServiceCharge=false);

    public sealed record CreateOrderItemRequest(
        Guid MenuItemId,
        int Quantity,
        string? Notes,
        // Yemək balla alınır (yalnız qeydiyyatlı müştərinin öz sifarişində).
        bool Redeem = false);

    // Masada bu ofisiantın açıq hesabı varsa, yeməklər ona əlavə olunur və AddedToExisting = true olur.
    public sealed record CreateRestaurantOrderResult(
          Guid OrderId,
          bool AddedToExisting,
          Guid WaiterId = default,
          int TableNumber = 0);


}
