using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Domain.Entities
{
    public class Customer
    {
        public const int NameMaxLength = 60;
        public const int PhoneMaxLength = 16;
        public const int MaxFailedLogins = 5;
        public static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(5);
        public Guid Id { get; set; }
        public string FirstName { get; private set; } = null!;
        public string LastName { get; private set; }= null!;
        public string PhoneNumber { get; private set; } = null!;
        public string? PasswordHash { get; private set; }
        public bool IsGuest => PasswordHash is null;
        public int FailedLoginCount { get; private set; }
        public DateTimeOffset? LockedUntil { get; private set; }
        public DateTimeOffset CreatedAt { get; private set; }
        public DateTimeOffset? RegisteredAt { get; private set; }
        private Customer() { }

        public static Customer CreateGuest(string firstName, string lastName, string phoneNumber) =>
               new()
               {
                   Id = Guid.NewGuid(),
                   FirstName = NormalizeName(firstName, nameof(firstName)),
                   LastName = NormalizeName(lastName, nameof(lastName)),
                   PhoneNumber = NormalizePhone(phoneNumber),
                   CreatedAt = DateTimeOffset.UtcNow,
               };
        public static string NormalizePhone(string phoneNumber)
        {
            var digits = new string((phoneNumber ?? string.Empty).Where(char.IsDigit).ToArray());
            if (digits.StartsWith("994") && digits.Length == 12) return "+" + digits;
            if (digits.StartsWith('0') && digits.Length == 10) return "+994" + digits[1..];
            if (digits.Length == 9) return "+994" + digits;
            throw new ArgumentException("Telefon nömrəsi düzgün deyil. Nümunə: +994 50 123 45 67", nameof(phoneNumber));
        }
        public void UpdateGuestName(string firstName, string lastName)
        {
            if (!IsGuest)
                throw new InvalidOperationException("Qeydiyyatlı hesabın adı qonaq girişi ilə dəyişmir.");

            FirstName = NormalizeName(firstName, nameof(firstName));
            LastName = NormalizeName(lastName, nameof(lastName));
        }

        public void Register(string firstName, string lastName, string passwordHash)
        {
            if (!IsGuest)
                throw new InvalidOperationException("Bu nömrə ilə hesab artıq var.");
            if (string.IsNullOrWhiteSpace(passwordHash))
                throw new ArgumentException("Şifrə boş ola bilməz.", nameof(passwordHash));

            FirstName = NormalizeName(firstName, nameof(firstName));
            LastName = NormalizeName(lastName, nameof(lastName));
            PasswordHash = passwordHash;
            RegisteredAt = DateTimeOffset.UtcNow;
        }

        public bool IsLockedOut(DateTimeOffset now) => LockedUntil.HasValue && LockedUntil.Value > now;

        public void RegisterFailedLogin(DateTimeOffset now)
        {
            FailedLoginCount++;
            if (FailedLoginCount < MaxFailedLogins) return;

            LockedUntil = now.Add(LockoutDuration);
            FailedLoginCount = 0;
        }

        public void RegisterSuccessfulLogin()
        {
            FailedLoginCount = 0;
            LockedUntil = null;
        }
        private static string NormalizeName(string value, string parameterName)
        {
            var trimmed = (value ?? string.Empty).Trim();
            if (trimmed.Length == 0)
                throw new ArgumentException("Ad və soyad boş ola bilməz.", parameterName);
            if (trimmed.Length > NameMaxLength)
                throw new ArgumentException($"Ad və soyad {NameMaxLength} simvoldan uzun ola bilməz.", parameterName);
            return trimmed;
        }
    }
}
