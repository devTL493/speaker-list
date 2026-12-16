import { appUrl } from "@/lib/basePath";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Share2, Copy, QrCode, MonitorPlay } from "lucide-react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";

type Props = {
  eventId: string;
};

export function EventSharing({ eventId }: Props) {
  const { toast } = useToast();
  const [showDialog, setShowDialog] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const eventUrl = appUrl(`/event/${eventId}`);
  const eventCode = eventId.slice(0, 8).toUpperCase();

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: "Kopiert!",
      description: `${label} wurde in die Zwischenablage kopiert`,
    });
  };

  return (
    <>
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogTrigger asChild>
          <Button variant="outline" size="icon" className="h-11 w-11 sm:h-10 sm:w-10" aria-label="Veranstaltung teilen">
            <Share2 className="h-4 w-4" />
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Veranstaltung teilen</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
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

            <Button variant="outline" className="w-full" onClick={() => setShowQR(true)}>
              <QrCode className="mr-2 h-4 w-4" />
              QR-Code anzeigen
            </Button>

            <Button asChild variant="outline" className="w-full">
              <Link to={`/event/${eventId}/present`} target="_blank" rel="noopener">
                <MonitorPlay className="mr-2 h-4 w-4" />
                Präsentation in neuem Tab öffnen
              </Link>
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showQR} onOpenChange={setShowQR}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>QR-Code scannen zum Beitreten</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-4">
            <div className="bg-white p-4 rounded-lg">
              <QRCodeSVG value={eventUrl} size={256} className="h-auto max-w-full" />
            </div>
            <p className="text-sm text-muted-foreground text-center">
              Teilnehmende können diesen QR-Code scannen, um direkt beizutreten
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
