import { getTranslations } from "next-intl/server";

/**
 * Next's built-in 404, copied so English is pixel-identical to what it was before this file
 * existed, with the sentence translated and the divider on the reading side of the number.
 * Its two colour sets (Next's own values) follow the app's theme class on <html>, not the OS setting:
 * the default is dark, and a visitor who chose light on a dark OS must not get a black page.
 */
export default async function NotFound() {
  const t = await getTranslations("common.notFound");
  const message = t("message");

  return (
    <>
      <title>{`404: ${message}`}</title>
      <div
        style={{
          fontFamily:
            'system-ui,"Segoe UI",Roboto,Helvetica,Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji"',
          height: "100vh",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div>
          <style
            dangerouslySetInnerHTML={{
              __html: `body{color:#fff;background:#000;margin:0}.next-error-h1{border-inline-end:1px solid rgba(255,255,255,.3)}.light body{color:#000;background:#fff}.light .next-error-h1{border-inline-end:1px solid rgba(0,0,0,.3)}`,
            }}
          />
          <h1
            className="next-error-h1"
            style={{
              display: "inline-block",
              marginBlock: 0,
              marginInline: "0 20px",
              paddingBlock: 0,
              paddingInline: "0 23px",
              fontSize: 24,
              fontWeight: 500,
              verticalAlign: "top",
              lineHeight: "49px",
            }}
          >
            404
          </h1>
          <div style={{ display: "inline-block" }}>
            <h2 style={{ fontSize: 14, fontWeight: 400, lineHeight: "49px", margin: 0 }}>{message}</h2>
          </div>
        </div>
      </div>
    </>
  );
}
