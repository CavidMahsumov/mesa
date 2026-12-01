using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.AccessControl;
using System.Text;
using System.Threading.Tasks;
using System.Security.Cryptography;

namespace Restaurant.Domain.Entities
{
    public class Table
    {

        public Guid Id { get; private set; }
        public Guid TenantId { get; private set; }
        public int Number { get; private set; }
        public int Capacity { get; private set; }
        public bool IsActive { get; private set; }
        public DateTimeOffset CreatedAt { get; private set; }
        public decimal PositionX { get; private set; }
        public decimal PositionY { get; private set; }
        public string QrToken { get; private set; } = null!;

        private Table() { } // EF Core üçün

        public Table(
            Guid tenantId,
            int number,
            int capacity,
            decimal positionX,
            decimal positionY)
        {
            if (tenantId == Guid.Empty)
                throw new ArgumentException("Tenant ID boş ola bilməz.", nameof(tenantId));

            if (number <= 0)
                throw new ArgumentOutOfRangeException(nameof(number));

            if (capacity <= 0)
                throw new ArgumentOutOfRangeException(nameof(capacity));

            ValidatePosition(positionX, positionY);

            Id = Guid.NewGuid();
            TenantId = tenantId;
            Number = number;
            Capacity = capacity;
            PositionX = positionX;
            PositionY = positionY;
            IsActive = true;
            CreatedAt = DateTimeOffset.UtcNow;
            QrToken = NewQrToken();
        }

        public void MoveTo(decimal positionX, decimal positionY)
        {
            ValidatePosition(positionX, positionY);
            PositionX = positionX;
            PositionY = positionY;
        }

        public void UpdateDetails(int number, int capacity, decimal positionX, decimal positionY)
        {
            if (number <= 0)
                throw new ArgumentOutOfRangeException(nameof(number));

            if (capacity <= 0)
                throw new ArgumentOutOfRangeException(nameof(capacity));

            ValidatePosition(positionX, positionY);

            Number = number;
            Capacity = capacity;
            PositionX = positionX;
            PositionY = positionY;
        }
        // Silinən masa köhnə hesablarda qalır, amma planda, QR-da və rezervdə görünmür.
        public void Deactivate() => IsActive = false;

        public void RegenerateQrToken() => QrToken = NewQrToken();

        private static string NewQrToken() =>
            Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)).Replace('+', '-').Replace('/', '_');

        private static void ValidatePosition(decimal x, decimal y)
        {

            if (x < 0 || x > 100)
                throw new ArgumentOutOfRangeException(nameof(x), "X mövqeyi 0–100 arasında olmalıdır.");

            if (y < 0 || y > 100)
                throw new ArgumentOutOfRangeException(nameof(y), "Y mövqeyi 0–100 arasında olmalıdır.");
        }
    }
}
