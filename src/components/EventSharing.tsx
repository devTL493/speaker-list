import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Share2, Copy, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

type Props = {
  eventId: string;
};

export function EventSharing({ eventId }: Props) {
  const { toast } = useToast();
  const [showQR, setShowQR] = useState(false);
  const eventUrl = `${window.location.origin}/event/${eventId}`;
  const eventCode = eventId.slice(0, 8).toUpperCase();

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: "Kopiert!",
      description: `${label} wurde in die Zwischenablage kopiert`,
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Share2 className="h-5 w-5" />
          Veranstaltung teilen
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label htmlFor="event-code" className="text-sm font-medium">
            Veranstaltungs-Code
          </Label>
          <div className="flex gap-2 mt-1">
            <Input
              id="event-code"
              value={eventCode}
              readOnly
              className="font-mono text-lg"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyToClipboard(eventCode, "Veranstaltungs-Code")}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Teilnehmende können diesen Code auf der Startseite eingeben
          </p>
        </div>

        <div>
          <Label htmlFor="event-link" className="text-sm font-medium">
            Direkter Link
          </Label>
          <div className="flex gap-2 mt-1">
            <Input
              id="event-link"
              value={eventUrl}
              readOnly
              className="text-sm"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyToClipboard(eventUrl, "Link")}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <Dialog open={showQR} onOpenChange={setShowQR}>
          <DialogTrigger asChild>
            <Button variant="outline" className="w-full">
              <QrCode className="mr-2 h-4 w-4" />
              QR-Code anzeigen
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>QR-Code scannen zum Beitreten</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="bg-white p-4 rounded-lg">
                <QRCodeSVG value={eventUrl} size={256} />
              </div>
              <p className="text-sm text-muted-foreground text-center">
                Teilnehmende können diesen QR-Code scannen, um direkt beizutreten
              </p>
            </div>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
