/**
 * mobile/app/booking/receipt/[id].tsx
 * Module 8: Digital Pavti Screen (Phase 7).
 * View receipt details + QR verification code, download PDF, preview PDF, and share via WhatsApp.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { File } from "expo-file-system";
import { ReceiptItem, receiptService } from "../../../services/receiptService";
import { extractMobileApiError } from "../../../services/api";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { Colors, Radius, Spacing } from "../../../constants/theme";

export default function DigitalPavtiScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const bookingId = Number(params.id);

  const [receipt, setReceipt] = useState<ReceiptItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReceipt = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await receiptService.getReceipt(bookingId);
      setReceipt(data);
    } catch (err) {
      setError(extractMobileApiError(err, "Failed to load official Pavti."));
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    loadReceipt();
  }, [loadReceipt]);

  const handleDownloadAndPreview = async () => {
    if (!receipt) return;
    setDownloading(true);
    try {
      const file = await receiptService.downloadPavtiPdf(
        bookingId,
        receipt.receipt_number
      );
      const canPreview = await File.canPreview(file);
      if (canPreview) {
        await File.preview(file, {
          title: `${receipt.receipt_number}.pdf`,
          mimeType: "application/pdf",
        });
      } else {
        Alert.alert(
          "Pavti Downloaded",
          `Saved ${receipt.receipt_number}.pdf. Opening share menu so you can save or view it.`,
          [
            {
              text: "Open / Save PDF",
              onPress: () => receiptService.sharePdf(file, receipt.receipt_number),
            },
            { text: "Done" },
          ]
        );
      }
    } catch (err) {
      Alert.alert(
        "Download Failed",
        extractMobileApiError(err, "Could not download PDF Pavti.")
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (!receipt) return;
    setSharing(true);
    try {
      const file = await receiptService.downloadPavtiPdf(
        bookingId,
        receipt.receipt_number
      );
      await receiptService.sharePdf(file, receipt.receipt_number);
    } catch (err) {
      Alert.alert(
        "Share Failed",
        extractMobileApiError(err, "Could not share PDF Pavti.")
      );
    } finally {
      setSharing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Official Digital Pavti</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.loaderText}>Preparing Official Pavti...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : receipt ? (
          <>
            {/* Official Header Card */}
            <View style={styles.heroCard}>
              <Text style={styles.heroTag}>OFFICIAL BOOKING RECEIPT (PAVTI)</Text>
              <Text style={styles.receiptNumber}>{receipt.receipt_number}</Text>
              <Text style={styles.bookingRef}>
                Booking Ref: {receipt.booking_reference}
              </Text>
            </View>

            {/* Details Card */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Booking &amp; Payment Summary</Text>
              <InfoRow label="Hall" value={receipt.hall_name} />
              <InfoRow label="Event Date" value={`${receipt.booking_date} (24 Hrs)`} />
              <InfoRow label="Function" value={receipt.function_type_display} />
              <InfoRow label="Customer" value={receipt.customer_name} />
              <InfoRow label="Mobile" value={receipt.customer_mobile} />
              <InfoRow
                label="Total Amount"
                value={`₹${Number(receipt.total_amount).toLocaleString("en-IN")}`}
              />
              <InfoRow
                label="Amount Paid"
                value={`₹${Number(receipt.amount_paid).toLocaleString("en-IN")}`}
              />
              <InfoRow
                label="Balance Due"
                value={`₹${Number(receipt.balance_amount).toLocaleString("en-IN")}`}
              />
              <InfoRow label="Payment Status" value={receipt.payment_status} />
            </View>

            {/* QR Verification Card */}
            <View style={styles.qrCard}>
              <Text style={styles.sectionTitle}>QR Receipt Verification</Text>
              {receipt.qr_image_base64 ? (
                <Image
                  source={{ uri: receipt.qr_image_base64 }}
                  style={styles.qrImage}
                />
              ) : null}
              <Text style={styles.qrCodeText}>
                Code: {receipt.qr_verification_code}
              </Text>
              <TouchableOpacity
                onPress={() => Linking.openURL(receipt.verify_url).catch(() => {})}
              >
                <Text style={styles.verifyLink}>Verify Online</Text>
              </TouchableOpacity>
            </View>

            {/* Actions */}
            <PrimaryButton
              title="Download / View PDF Pavti"
              onPress={handleDownloadAndPreview}
              loading={downloading}
            />

            <PrimaryButton
              title="Share PDF via WhatsApp / Apps"
              variant="outline"
              onPress={handleShareWhatsApp}
              loading={sharing}
            />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  topBar: {
    backgroundColor: Colors.primaryDark,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    padding: 4,
  },
  topBarTitle: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: "700",
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  centerBox: {
    paddingVertical: 50,
    alignItems: "center",
    gap: 10,
  },
  loaderText: {
    color: Colors.textMuted,
    fontSize: 13.5,
  },
  errorCard: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  errorText: {
    color: Colors.danger,
    fontWeight: "600",
  },
  heroCard: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
  },
  heroTag: {
    color: Colors.gold,
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  receiptNumber: {
    marginTop: 6,
    color: Colors.white,
    fontSize: 22,
    fontWeight: "800",
  },
  bookingRef: {
    marginTop: 4,
    color: "rgba(255,255,255,0.85)",
    fontSize: 13.5,
    fontWeight: "600",
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.primaryDark,
    marginBottom: 10,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceMuted,
    gap: 12,
  },
  infoLabel: {
    fontSize: 13,
    color: Colors.textMuted,
    fontWeight: "600",
  },
  infoValue: {
    fontSize: 13.5,
    color: Colors.text,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  qrCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
  },
  qrImage: {
    width: 170,
    height: 170,
    marginVertical: 8,
  },
  qrCodeText: {
    fontSize: 11.5,
    color: Colors.textMuted,
    textAlign: "center",
  },
  verifyLink: {
    marginTop: 8,
    color: Colors.primary,
    fontSize: 13.5,
    fontWeight: "700",
  },
});
