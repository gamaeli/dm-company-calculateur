const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { defineSecret } = require("firebase-functions/params");
const { Resend } = require("resend");

const resendApiKey = defineSecret("RESEND_API_KEY");

function escapeHtml(value) {
  return String(value ?? "—").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function formatPrice(value) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(amount)
    : "À confirmer";
}

exports.notifyNewReservation = onDocumentCreated(
  {
    document: "reservations/{reservationId}",
    region: "europe-west1",
    secrets: [resendApiKey],
    maxInstances: 3,
  },
  async (event) => {
    const reservation = event.data?.data();
    if (!reservation) return;

    const name = escapeHtml(reservation.customerName || "Nouveau client");
    const phone = escapeHtml(reservation.customerPhone || "Non renseigné");
    const customerEmail = escapeHtml(reservation.customerEmail || "Non renseigné");
    const date = escapeHtml(reservation.date || "À confirmer");
    const time = escapeHtml(reservation.time || "À confirmer");
    const pickup = escapeHtml(reservation.pickup || "Non renseigné");
    const destination = escapeHtml(reservation.destination || "Non renseignée");
    const passengers = escapeHtml(reservation.passengers || "Non renseigné");
    const notes = escapeHtml(reservation.notes || "Aucun message");
    const distance = Number(reservation.distanceKm);
    const distanceLabel = Number.isFinite(distance)
      ? distance.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " km"
      : "À calculer";
    const price = formatPrice(reservation.price);

    const resend = new Resend(resendApiKey.value());
    const { error } = await resend.emails.send({
      from: "D.M. Company <reservations@dmcompanyvtc.com>",
      to: ["dm.company.vtc@gmail.com"],
      subject: "Nouvelle demande VTC — " + (reservation.customerName || "Client"),
      html: `
        <div style="font-family:Arial,sans-serif;color:#171717;max-width:640px;margin:auto">
          <h2 style="background:#080808;color:#d4af37;padding:22px">D.M. COMPANY — Nouvelle réservation</h2>
          <p>Une nouvelle demande vient d'être reçue sur le site.</p>
          <table style="border-collapse:collapse;width:100%">
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Client</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${name}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Téléphone</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${phone}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>E-mail</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${customerEmail}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Date / heure</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${date} — ${time}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Départ</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${pickup}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Destination</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${destination}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Passagers</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${passengers}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Distance estimée</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${distanceLabel}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Tarif estimé</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${price}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>Message</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${notes}</td></tr>
          </table>
          <p style="color:#777;font-size:12px">Demande enregistrée dans Firebase — Référence : ${escapeHtml(event.params.reservationId)}</p>
        </div>
      `,
    });

    if (error) {
      throw new Error("Resend email failed: " + error.message);
    }

    // Send a receipt to the customer when the booking form contains an email address.
    if (reservation.customerEmail) {
      const language = ["fr", "pt", "en"].includes(reservation.language) ? reservation.language : "fr";
      const messages = {
        fr: {
          subject: "Nous avons bien reçu votre demande — D.M. Company",
          title: "Demande bien reçue",
          greeting: "Bonjour " + (reservation.customerName || "") + ",",
          intro: "Nous avons bien reçu votre demande de devis. Il ne s'agit pas encore d'une confirmation de réservation : notre équipe vous recontactera pour vous communiquer une proposition personnalisée.",
          date: "Date et heure", pickup: "Départ", destination: "Destination", passengers: "Passagers",
          closing: "Merci d'avoir choisi D.M. Company. À très bientôt !"
        },
        pt: {
          subject: "Recebemos sua solicitação — D.M. Company",
          title: "Solicitação recebida",
          greeting: "Olá " + (reservation.customerName || "") + ",",
          intro: "Recebemos sua solicitação de orçamento. Esta mensagem ainda não confirma a reserva: nossa equipe entrará em contato para enviar uma proposta personalizada.",
          date: "Data e horário", pickup: "Partida", destination: "Destino", passengers: "Passageiros",
          closing: "Obrigado por escolher a D.M. Company. Até breve!"
        },
        en: {
          subject: "We received your request — D.M. Company",
          title: "Request received",
          greeting: "Hello " + (reservation.customerName || "") + ",",
          intro: "We have received your quote request. This email is not a booking confirmation yet: our team will contact you with a personalised offer.",
          date: "Date and time", pickup: "Pickup", destination: "Destination", passengers: "Passengers",
          closing: "Thank you for choosing D.M. Company. We look forward to speaking with you!"
        }
      };
      const words = messages[language];
      const customerResult = await resend.emails.send({
        from: "D.M. Company <reservations@dmcompanyvtc.com>",
        to: [reservation.customerEmail],
        subject: words.subject,
        html: `
          <div style="font-family:Arial,sans-serif;color:#171717;max-width:640px;margin:auto">
            <h2 style="background:#080808;color:#d4af37;padding:22px">D.M. COMPANY — ${words.title}</h2>
            <p>${escapeHtml(words.greeting)}</p>
            <p>${escapeHtml(words.intro)}</p>
            <table style="border-collapse:collapse;width:100%">
              <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>${words.date}</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${date} — ${time}</td></tr>
              <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>${words.pickup}</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${pickup}</td></tr>
              <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>${words.destination}</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${destination}</td></tr>
              <tr><td style="padding:9px;border-bottom:1px solid #ddd"><b>${words.passengers}</b></td><td style="padding:9px;border-bottom:1px solid #ddd">${passengers}</td></tr>
            </table>
            <p>${escapeHtml(words.closing)}</p>
            <p style="color:#777;font-size:12px">dm.company.vtc@gmail.com · dmcompanyvtc.com</p>
          </div>
        `,
      });
      if (customerResult.error) {
        throw new Error("Customer confirmation email failed: " + customerResult.error.message);
      }
    }
  }
);
