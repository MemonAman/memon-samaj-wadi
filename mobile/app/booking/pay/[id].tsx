/**
 * mobile/app/booking/pay/[id].tsx
 * Customer Payment Screen (Phase 6).
 * Supports Razorpay online checkout (via Expo-compatible WebView) with
 * mandatory backend HMAC-SHA256 verification, plus offline cash info.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import {
  BookingPaymentSummary,
  paymentService,
  RazorpayCheckoutPayload,
} from "../../../services/paymentService";
import { extractMobileApiError } from "../../../services/api";
import { FormField } from "../../../components/FormField";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { Colors, Radius, Spacing } from "../../../constants/theme";

function buildRazorpayHtml(checkout: RazorpayCheckoutPayload): string {
  const safePayload = JSON.stringify({
    key: checkout.key_id,
    amount: checkout.amount_paise,
    currency: checkout.currency,
    name: checkout.name,
    description: checkout.description,
    order_id: checkout.order_id,
    prefill: checkout.prefill,
    theme: { color: "#0F4C3A" },
  });

  return `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
    <style>
      body { font-family: sans-serif; display:flex; align-items:center; justify-content:center; height:100vh; margin:0; background:#F4F6F5; color:#1A2421; }
    </style>
  </head>
  <body>
    <p>Opening Razorpay secure checkout...</p>
    <script>
      var options = ${safePayload};
      options.handler = function (response) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: "SUCCESS",
          razorpay_order_id: response.razorpay_order_id,
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_signature: response.razorpay_signature
        }));
      };
      options.modal = {
        ondismiss: function () {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: "DISMISSED" }));
        }
      };
      var rzp = new Razorpay(options);
      rzp.on("payment.failed", function (resp) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: "FAILED",
          description: (resp && resp.error && resp.error.description) || "Payment failed."
        }));
      });
      rzp.open();
    </script>
  </body>
</html>`;
}

export default function PayBookingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const bookingId = Number(params.id);

  const [summary, setSummary] = useState<BookingPaymentSummary | null>(null);
  const [razorpayEnabled, setRazorpayEnabled] = useState(false);
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [initiating, setInitiating] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [checkoutData, setCheckoutData] = useState<RazorpayCheckoutPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await paymentService.getBookingPayments(bookingId);
      setSummary(res.summary);
      setRazorpayEnabled(res.razorpay_enabled);

      const remaining = Number(res.summary.balance_amount);
      const advRemaining = Math.max(
        0,
        Number(res.summary.advance_amount_required) - Number(res.summary.amount_paid)
      );
      setAmount(
        advRemaining > 0 ? advRemaining.toFixed(2) : remaining.toFixed(2)
      );
    } catch (err) {
      setError(extractMobileApiError(err, "Failed to load payment details."));
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleStartOnlinePayment = async () => {
    if (!summary) return;
    setError(null);

    const numAmount = Number(amount);
    const balance = Number(summary.balance_amount);
    if (!numAmount || numAmount <= 0) {
      setError("Enter a valid payment amount greater than 0.");
      return;
    }
    if (numAmount > balance) {
      setError(`Amount cannot exceed remaining balance of ₹${balance}.`);
      return;
    }

    setInitiating(true);
    try {
      const res = await paymentService.createOrder(bookingId, numAmount.toFixed(2));
      setCheckoutData(res.razorpay);
    } catch (err) {
      setError(extractMobileApiError(err, "Could not initiate payment order."));
    } finally {
      setInitiating(false);
    }
  };

  const handleWebViewMessage = async (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === "DISMISSED") {
        setCheckoutData(null);
        return;
      }
      if (msg.type === "FAILED") {
        setCheckoutData(null);
        setError(msg.description || "Payment did not complete.");
        return;
      }
      if (msg.type === "SUCCESS") {
        setCheckoutData(null);
        setVerifying(true);
        try {
          const verifyRes = await paymentService.verifyPayment({
            razorpay_order_id: msg.razorpay_order_id,
            razorpay_payment_id: msg.razorpay_payment_id,
            razorpay_signature: msg.razorpay_signature,
          });
          Alert.alert("Payment Verified", verifyRes.message, [
            {
              text: "View Booking",
              onPress: () => router.replace(`/booking/${bookingId}`),
            },
          ]);
        } catch (verifyErr) {
          setError(
            extractMobileApiError(
              verifyErr,
              "Payment signature verification failed."
            )
          );
        } finally {
          setVerifying(false);
        }
      }
    } catch {
      // Ignore malformed non-JSON messages from WebView
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Complete Payment</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : (
          <>
            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {verifying ? (
              <View style={styles.infoBanner}>
                <ActivityIndicator color={Colors.primary} />
                <Text style={styles.infoBannerText}>
                  Verifying payment signature with server...
                </Text>
              </View>
            ) : null}

            {summary ? (
              <>
                <View style={styles.heroCard}>
                  <Text style={styles.refLabel}>{summary.booking_reference}</Text>
                  <Text style={styles.balanceLabel}>Remaining Balance</Text>
                  <Text style={styles.balanceValue}>
                    ₹{Number(summary.balance_amount).toLocaleString("en-IN")}
                  </Text>
                  <Text style={styles.policyNote}>
                    Total: ₹{Number(summary.total_amount).toLocaleString("en-IN")} &bull;
                    Paid: ₹{Number(summary.amount_paid).toLocaleString("en-IN")} &bull;
                    Advance Required: ₹
                    {Number(summary.advance_amount_required).toLocaleString("en-IN")}
                  </Text>
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Online Payment (Razorpay)</Text>

                  <View style={styles.presetRow}>
                    {Number(summary.advance_amount_required) >
                    Number(summary.amount_paid) ? (
                      <TouchableOpacity
                        style={styles.presetChip}
                        onPress={() =>
                          setAmount(
                            (
                              Number(summary.advance_amount_required) -
                              Number(summary.amount_paid)
                            ).toFixed(2)
                          )
                        }
                      >
                        <Text style={styles.presetText}>Pay Advance</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={styles.presetChip}
                      onPress={() =>
                        setAmount(Number(summary.balance_amount).toFixed(2))
                      }
                    >
                      <Text style={styles.presetText}>Pay Full Balance</Text>
                    </TouchableOpacity>
                  </View>

                  <FormField
                    label="Amount to Pay (INR)"
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                    hint="Partial payments are supported up to your remaining balance."
                  />

                  {!razorpayEnabled ? (
                    <View style={styles.warnBox}>
                      <Text style={styles.warnText}>
                        Online Razorpay keys are not configured on the server yet.
                        You can pay in cash at the Samaj office and the admin will
                        record your receipt immediately.
                      </Text>
                    </View>
                  ) : null}

                  <PrimaryButton
                    title="Pay Online via Razorpay"
                    onPress={handleStartOnlinePayment}
                    loading={initiating || verifying}
                    disabled={Number(summary.balance_amount) <= 0}
                  />
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Offline Office Cash Option</Text>
                  <Text style={styles.cashText}>
                    You may also pay cash directly at the Memon Samaj Wadi office
                    using booking reference{" "}
                    <Text style={{ fontWeight: "700" }}>
                      {summary.booking_reference}
                    </Text>
                    . Once the committee administrator records your cash payment,
                    your status and Pavti update automatically.
                  </Text>
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Razorpay WebView Checkout Modal */}
      <Modal
        visible={Boolean(checkoutData)}
        animationType="slide"
        onRequestClose={() => setCheckoutData(null)}
      >
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={() => setCheckoutData(null)}
              style={styles.backBtn}
            >
              <Ionicons name="close" size={24} color={Colors.white} />
            </TouchableOpacity>
            <Text style={styles.topBarTitle}>Secure Razorpay Checkout</Text>
          </View>
          {checkoutData ? (
            <WebView
              originWhitelist={["*"]}
              source={{ html: buildRazorpayHtml(checkoutData) }}
              onMessage={handleWebViewMessage}
              javaScriptEnabled
              domStorageEnabled
            />
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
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
    paddingVertical: 40,
    alignItems: "center",
  },
  errorBanner: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13.5,
    fontWeight: "600",
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.primarySoft,
    padding: 12,
    borderRadius: Radius.md,
  },
  infoBannerText: {
    color: Colors.primaryDark,
    fontWeight: "600",
  },
  heroCard: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
  },
  refLabel: {
    color: Colors.gold,
    fontSize: 13,
    fontWeight: "700",
  },
  balanceLabel: {
    marginTop: 8,
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
  },
  balanceValue: {
    color: Colors.white,
    fontSize: 28,
    fontWeight: "800",
  },
  policyNote: {
    marginTop: 8,
    color: "rgba(255,255,255,0.85)",
    fontSize: 12.5,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.primaryDark,
    marginBottom: 12,
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  presetChip: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: Radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  presetText: {
    color: Colors.primaryDark,
    fontSize: 12.5,
    fontWeight: "700",
  },
  warnBox: {
    backgroundColor: Colors.goldSoft,
    borderWidth: 1,
    borderColor: Colors.gold,
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: 12,
  },
  warnText: {
    color: Colors.goldDark,
    fontSize: 12.5,
    lineHeight: 18,
  },
  cashText: {
    fontSize: 13.5,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
});
