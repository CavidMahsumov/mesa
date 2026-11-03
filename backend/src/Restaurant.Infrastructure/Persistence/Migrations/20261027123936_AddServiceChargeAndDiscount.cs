using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddServiceChargeAndDiscount : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "ServiceChargePercent",
                table: "Tenants",
                type: "numeric(5,2)",
                precision: 5,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "DiscountAmount",
                table: "RestaurantOrders",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<int>(
                name: "DiscountType",
                table: "RestaurantOrders",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "DiscountValue",
                table: "RestaurantOrders",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<Guid>(
                name: "DiscountedByUserId",
                table: "RestaurantOrders",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ServiceChargeAmount",
                table: "RestaurantOrders",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<bool>(
                name: "ServiceChargeApplied",
                table: "RestaurantOrders",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "ServiceChargePercent",
                table: "RestaurantOrders",
                type: "numeric(5,2)",
                precision: 5,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "SubtotalAmount",
                table: "RestaurantOrders",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "TotalAmount",
                table: "RestaurantOrders",
                type: "numeric(10,2)",
                precision: 10,
                scale: 2,
                nullable: false,
                defaultValue: 0m);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ServiceChargePercent",
                table: "Tenants");

            migrationBuilder.DropColumn(
                name: "DiscountAmount",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "DiscountType",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "DiscountValue",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "DiscountedByUserId",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "ServiceChargeAmount",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "ServiceChargeApplied",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "ServiceChargePercent",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "SubtotalAmount",
                table: "RestaurantOrders");

            migrationBuilder.DropColumn(
                name: "TotalAmount",
                table: "RestaurantOrders");
        }
    }
}
