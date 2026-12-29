import { usePwaInstall } from '../../context/PwaInstallContext';
import { Button, IconButton } from '../../design/Button';
import { Dialog } from '../../design/Dialog';
import { Icon } from '../../design/Icon';
import '../../design/report.css';

/**
 * Offers to put the app on the home screen, once per visitor. The browser
 * sends the offer late. So it lies over the page and moves nothing.
 */
export function InstallAppBanner() {
  const {
    canPromptInstall,
    isIosSafari,
    isInstalled,
    isBannerDismissed,
    isIosHelpOpen,
    promptInstall,
    dismissBanner,
    openIosHelp,
    closeIosHelp,
  } = usePwaInstall();
  const isShown =
    !isInstalled && !isBannerDismissed && (canPromptInstall || isIosSafari);

  return (
    <>
      {isShown && (
        <aside
          aria-label="App installieren"
          className="bw-install bw-install-banner doc-print-hide"
        >
          <p className="min-w-0">
            Als App installieren – so geht der Spielplan auch ohne Empfang.
          </p>
          {canPromptInstall ? (
            <Button
              className="bw-install-action"
              onClick={() => void promptInstall()}
            >
              Installieren
            </Button>
          ) : (
            <Button className="bw-install-action" onClick={openIosHelp}>
              Anleitung
            </Button>
          )}
          <IconButton
            icon="close"
            label="Hinweis schließen"
            onClick={dismissBanner}
          />
        </aside>
      )}
      <Dialog
        isOpen={isIosHelpOpen}
        title="Auf dem iPhone installieren"
        onClose={closeIosHelp}
        footer={
          <Button kind="main" className="flex-1" onClick={closeIosHelp}>
            Verstanden
          </Button>
        }
      >
        <ol className="list-decimal space-y-3 pl-5">
          <li>
            Tippe in Safari unten auf das Zeichen „Teilen“
            <Icon
              name="share"
              size={20}
              className="ml-1 inline align-text-bottom"
            />
            .
          </li>
          <li>Wähle „Zum Home-Bildschirm“ und dann „Hinzufügen“.</li>
        </ol>
      </Dialog>
    </>
  );
}
