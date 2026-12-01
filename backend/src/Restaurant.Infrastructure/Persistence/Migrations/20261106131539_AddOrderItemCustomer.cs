using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrderItemCustomer : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "OrderedByCustomerId",
                table: "OrderItems",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_OrderItems_OrderedByCustomerId",
                table: "OrderItems",
                column: "OrderedByCustomerId");

            migrationBuilder.AddForeignKey(
                name: "FK_OrderItems_Customers_OrderedByCustomerId",
                table: "OrderItems",
                column: "OrderedByCustomerId",
                principalTable: "Customers",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_OrderItems_Customers_OrderedByCustomerId",
                table: "OrderItems");

            migrationBuilder.DropIndex(
                name: "IX_OrderItems_OrderedByCustomerId",
                table: "OrderItems");

            migrationBuilder.DropColumn(
                name: "OrderedByCustomerId",
                table: "OrderItems");
        }
    }
}
